"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { imagesMissingAlt, sanitizePageHtml } from "@/lib/site/html";
import {
  fieldErrorsFrom,
  pageContentSchema,
  pageKindSchema,
  pageSettingsSchema,
} from "@/lib/site/schema";
import { pagePath, type PageKind } from "@/lib/site/slug";
import { planContentSave, type PageStatus } from "@/lib/site/status";
import {
  SITE_IMAGE_MAX_BYTES,
  SITE_IMAGE_TYPES,
  uploadSiteImage,
} from "@/lib/site-storage";

/**
 * Server actions for the website page editor (/admin/site).
 *
 * Every action checks for an admin session first and then writes with that
 * admin's own database rights, so row-level security is a second lock on
 * the same door. History rows and address-change redirects are written by
 * database triggers, not here.
 *
 * Draft and publish:
 *  - A page that is not public keeps its working text in site_pages.
 *  - Once a page is public, "Save draft" writes to site_page_drafts and the
 *    public text is left alone until "Publish changes".
 *  - The address, summary, search settings, and lead image are settings,
 *    not drafts: they apply as soon as they are saved.
 */

export type SiteActionState =
  | { ok: true; message: string; at: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

type Supabase = Awaited<ReturnType<typeof createClient>>;

interface PageRow {
  id: string;
  kind: PageKind;
  slug: string;
  status: PageStatus;
  published_at: string | null;
}

async function loadPage(supabase: Supabase, id: string): Promise<PageRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await supabase
    .from("site_pages")
    .select("id,kind,slug,status,published_at")
    .eq("id", id)
    .maybeSingle();
  return (data as PageRow | null) ?? null;
}

/** Refresh the admin screens and every public place the page can appear. */
function refresh(page: { id: string; kind: PageKind; slug: string }, alsoSlug?: string) {
  revalidatePath("/admin/site");
  revalidatePath(`/admin/site/${page.id}`);
  revalidatePath(pagePath(page.kind, page.slug));
  if (alsoSlug && alsoSlug !== page.slug) revalidatePath(pagePath(page.kind, alsoSlug));
  if (page.kind === "update") revalidatePath("/updates");
}

const done = (message: string): SiteActionState => ({ ok: true, message, at: Date.now() });
const failed = (error: string, fieldErrors?: Record<string, string>): SiteActionState => ({
  ok: false,
  error,
  fieldErrors,
});

// ---------- CREATE ----------

export async function createSitePage(
  _prev: SiteActionState | undefined,
  formData: FormData
): Promise<SiteActionState> {
  const admin = await requireAdmin();

  const kind = pageKindSchema.safeParse(String(formData.get("kind") ?? "page"));
  if (!kind.success) return failed("Choose a page or an update.");

  const content = pageContentSchema.safeParse({
    title: String(formData.get("title") ?? ""),
    body_html: "",
  });
  const settings = pageSettingsSchema.safeParse({
    kind: kind.data,
    slug: String(formData.get("slug") ?? ""),
  });
  if (!content.success || !settings.success) {
    return failed("Please fix the highlighted fields.", {
      ...(content.success ? {} : fieldErrorsFrom(content.error.issues)),
      ...(settings.success ? {} : fieldErrorsFrom(settings.error.issues)),
    });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_pages")
    .insert({
      kind: kind.data,
      slug: settings.data.slug,
      title: content.data.title,
      body_html: "",
      status: "draft",
      created_by: admin.user_id,
      updated_by: admin.user_id,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return failed("That address is already taken.", { slug: "Already in use" });
    }
    return failed(`Could not create the page: ${error.message}`);
  }

  revalidatePath("/admin/site");
  redirect(`/admin/site/${data.id}`);
}

// ---------- CONTENT: save draft / publish ----------

export async function saveSitePageContent(
  _prev: SiteActionState | undefined,
  formData: FormData
): Promise<SiteActionState> {
  const admin = await requireAdmin();
  const supabase = await createClient();

  const page = await loadPage(supabase, String(formData.get("id") ?? ""));
  if (!page) return failed("This page no longer exists.");

  const intent = formData.get("intent") === "publish" ? "publish" : "save-draft";
  const parsed = pageContentSchema.safeParse({
    title: String(formData.get("title") ?? ""),
    body_html: String(formData.get("body_html") ?? ""),
  });
  if (!parsed.success) {
    return failed("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error.issues));
  }

  const title = parsed.data.title;
  const body_html = sanitizePageHtml(parsed.data.body_html, "store");

  if (intent === "publish") {
    const missing = imagesMissingAlt(body_html);
    if (missing > 0) {
      return failed(
        missing === 1
          ? "One image has no description. Select it in the text and add one before publishing."
          : `${missing} images have no description. Select each one in the text and add one before publishing.`,
        { body_html: "Every image needs a description" }
      );
    }
  }

  for (const step of planContentSave(page.status, intent)) {
    if (step.op === "update-page") {
      const { error } = await supabase
        .from("site_pages")
        .update({
          title,
          body_html,
          updated_by: admin.user_id,
          ...(step.setPublished ? { status: "published" } : {}),
        })
        .eq("id", page.id);
      if (error) return failed(`Could not save the page: ${error.message}`);
    } else if (step.op === "upsert-pending-draft") {
      const { error } = await supabase.from("site_page_drafts").upsert(
        {
          page_id: page.id,
          title,
          body_html,
          updated_by: admin.user_id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "page_id" }
      );
      if (error) return failed(`Could not save the draft: ${error.message}`);
    } else {
      const { error } = await supabase.from("site_page_drafts").delete().eq("page_id", page.id);
      if (error) {
        // The page itself is already published; only the leftover copy remains.
        refresh(page);
        return failed(
          `Published, but an older draft could not be cleared: ${error.message}. Use "Discard changes" to remove it.`
        );
      }
    }
  }

  refresh(page);
  if (intent === "publish") {
    return done(page.status === "published" ? "Changes published." : "Published.");
  }
  return done(
    page.status === "published"
      ? "Draft saved. Visitors still see the published version."
      : "Draft saved."
  );
}

// ---------- SETTINGS: address, summary, search, lead image ----------

export async function saveSitePageSettings(
  _prev: SiteActionState | undefined,
  formData: FormData
): Promise<SiteActionState> {
  const admin = await requireAdmin();
  const supabase = await createClient();

  const page = await loadPage(supabase, String(formData.get("id") ?? ""));
  if (!page) return failed("This page no longer exists.");

  const parsed = pageSettingsSchema.safeParse({
    kind: page.kind,
    slug: String(formData.get("slug") ?? ""),
    summary: String(formData.get("summary") ?? ""),
    seo_title: String(formData.get("seo_title") ?? ""),
    seo_description: String(formData.get("seo_description") ?? ""),
    hero_image_url: String(formData.get("hero_image_url") ?? ""),
    hero_image_alt: String(formData.get("hero_image_alt") ?? ""),
    noindex: formData.get("noindex") === "on",
  });
  if (!parsed.success) {
    return failed("Please fix the highlighted fields.", fieldErrorsFrom(parsed.error.issues));
  }

  const { kind: _kind, ...settings } = parsed.data;
  void _kind;
  const { error } = await supabase
    .from("site_pages")
    .update({ ...settings, updated_by: admin.user_id })
    .eq("id", page.id);

  if (error) {
    if (error.code === "23505") {
      return failed("That address is already taken.", { slug: "Already in use" });
    }
    return failed(`Could not save the settings: ${error.message}`);
  }

  refresh({ ...page, slug: settings.slug }, page.slug);
  const moved = settings.slug !== page.slug && page.published_at !== null;
  return done(
    moved
      ? `Settings saved. ${pagePath(page.kind, page.slug)} now forwards to ${pagePath(page.kind, settings.slug)}.`
      : "Settings saved."
  );
}

// ---------- STATUS: unpublish, archive, restore, discard, delete ----------

export async function changeSitePageStatus(
  _prev: SiteActionState | undefined,
  formData: FormData
): Promise<SiteActionState> {
  const admin = await requireAdmin();
  const supabase = await createClient();

  const page = await loadPage(supabase, String(formData.get("id") ?? ""));
  if (!page) return failed("This page no longer exists.");
  const op = String(formData.get("op") ?? "");

  if (op === "discard-draft") {
    const { error } = await supabase.from("site_page_drafts").delete().eq("page_id", page.id);
    if (error) return failed(`Could not discard the changes: ${error.message}`);
    refresh(page);
    return done("Unpublished changes discarded.");
  }

  if (op === "unpublish" || op === "archive") {
    if (op === "unpublish" && page.status !== "published") {
      return failed("This page is not published.");
    }
    // Carry any held-back edits into the page so they are not lost when it
    // stops being public and the page row becomes the working copy again.
    const { data: pending } = await supabase
      .from("site_page_drafts")
      .select("title,body_html")
      .eq("page_id", page.id)
      .maybeSingle();
    const { error } = await supabase
      .from("site_pages")
      .update({
        status: op === "archive" ? "archived" : "draft",
        updated_by: admin.user_id,
        ...(pending ? { title: pending.title, body_html: pending.body_html } : {}),
      })
      .eq("id", page.id);
    if (error) return failed(`Could not update the page: ${error.message}`);
    if (pending) await supabase.from("site_page_drafts").delete().eq("page_id", page.id);
    refresh(page);
    return done(
      op === "archive"
        ? "Archived. Visitors can no longer open this page."
        : "Unpublished. Visitors can no longer open this page."
    );
  }

  if (op === "restore") {
    if (page.status !== "archived") return failed("This page is not archived.");
    const { error } = await supabase
      .from("site_pages")
      .update({ status: "draft", updated_by: admin.user_id })
      .eq("id", page.id);
    if (error) return failed(`Could not restore the page: ${error.message}`);
    refresh(page);
    return done("Restored as a draft.");
  }

  if (op === "delete") {
    // A page that was ever public is archived instead, so its history and
    // any links to it are kept.
    if (page.published_at !== null) {
      return failed("This page has been published before. Archive it instead of deleting it.");
    }
    const { error } = await supabase.from("site_pages").delete().eq("id", page.id);
    if (error) return failed(`Could not delete the page: ${error.message}`);
    revalidatePath("/admin/site");
    redirect("/admin/site");
  }

  return failed("Unknown action.");
}

// ---------- LIST: publish, archive, restore without opening the page ----------

/**
 * The buttons on the /admin/site list. Publishing here makes the saved
 * text public as it stands, under the same checks as the editor's Publish
 * button; the text itself is not rewritten. Only a draft can be published
 * this way: a live page with held-back edits has to be opened, so nobody
 * publishes changes they have not looked at.
 */
export async function changeSitePageFromList(
  _prev: SiteActionState | undefined,
  formData: FormData
): Promise<SiteActionState> {
  const admin = await requireAdmin();
  const supabase = await createClient();

  const id = String(formData.get("id") ?? "");
  const op = String(formData.get("op") ?? "");
  const { data } = /^[0-9a-f-]{36}$/i.test(id)
    ? await supabase
        .from("site_pages")
        .select("id,kind,slug,status,title,body_html")
        .eq("id", id)
        .maybeSingle()
    : { data: null };
  const page = data as (Omit<PageRow, "published_at"> & { title: string; body_html: string }) | null;
  if (!page) return failed("This page no longer exists. Reload the list.");
  const name = `\u201c${page.title}\u201d`;

  if (op === "publish") {
    if (page.status === "published") {
      return failed(`${name} is already published. Open it to publish any changes.`);
    }
    if (page.status === "archived") {
      return failed(`${name} is archived. Restore it before publishing.`);
    }
    const content = pageContentSchema.safeParse({ title: page.title, body_html: page.body_html });
    if (!content.success) {
      return failed(`${name} cannot be published yet: ${content.error.issues[0].message}. Open it to fix this.`);
    }
    const missing = imagesMissingAlt(page.body_html);
    if (missing > 0) {
      return failed(
        missing === 1
          ? `${name} was not published: one image has no description. Open it and add one.`
          : `${name} was not published: ${missing} images have no description. Open it and add them.`
      );
    }
    // Only a row that is still a draft, in case it changed since the list loaded.
    const { data: changed, error } = await supabase
      .from("site_pages")
      .update({ status: "published", updated_by: admin.user_id })
      .eq("id", page.id)
      .eq("status", "draft")
      .select("id");
    if (error) return failed(`Could not publish ${name}: ${error.message}`);
    if (!changed || changed.length === 0) {
      return failed(`${name} was changed a moment ago and was not published. Reload the list.`);
    }
    refresh(page);
    return done(`Published ${name}.`);
  }

  if (op === "archive" || op === "restore") {
    const result = await changeSitePageStatus(undefined, formData);
    if (!result.ok) return result;
    if (op === "restore") return done(`Restored ${name} as a draft.`);
    return done(
      page.status === "published"
        ? `Archived ${name}. Visitors can no longer open it.`
        : `Archived ${name}. It is under Archived if you need it back.`
    );
  }

  return failed("Unknown action.");
}

// ---------- IMAGE UPLOAD ----------

export type SiteImageUploadResult = { ok: true; url: string } | { ok: false; error: string };

export async function uploadSiteImageAction(formData: FormData): Promise<SiteImageUploadResult> {
  await requireAdmin();
  try {
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, error: "Choose an image first." };
    }
    if (file.size > SITE_IMAGE_MAX_BYTES) {
      return { ok: false, error: "That image is larger than 5 MB. Export a smaller copy and try again." };
    }
    if (!SITE_IMAGE_TYPES.includes(file.type)) {
      return { ok: false, error: "Use a JPG, PNG, WEBP, or GIF image." };
    }
    const scope = String(formData.get("scope") ?? "") || "misc";
    return { ok: true, url: await uploadSiteImage(file, scope) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
