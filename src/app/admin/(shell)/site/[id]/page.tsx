import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import {
  changeSitePageStatus,
  saveSitePageContent,
  saveSitePageSettings,
  uploadSiteImageAction,
} from "../actions";
import { PageEditor, type EditorPage, type PendingDraft } from "../page-editor";

export const dynamic = "force-dynamic";

interface VersionRow {
  version: number;
  title: string;
  status: string;
  slug: string;
  edited_by_email: string | null;
  created_at: string;
}

const STATUS_WORD: Record<string, string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export default async function EditSitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: pageData }, { data: draftData }, { data: versionData }] = await Promise.all([
    supabase
      .from("site_pages")
      .select(
        "id,kind,slug,status,title,body_html,summary,seo_title,seo_description,hero_image_url,hero_image_alt,noindex,published_at,updated_at"
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("site_page_drafts")
      .select("title,body_html,updated_at")
      .eq("page_id", id)
      .maybeSingle(),
    supabase
      .from("site_page_versions")
      .select("version,title,status,slug,edited_by_email,created_at")
      .eq("page_id", id)
      .order("version", { ascending: false })
      .limit(15),
  ]);

  if (!pageData) notFound();
  const page = pageData as EditorPage;
  // A held-back draft only means something while the page is public.
  const pending = page.status === "published" ? ((draftData as PendingDraft | null) ?? null) : null;
  const versions = (versionData ?? []) as VersionRow[];

  return (
    <div className="space-y-6">
      <p className="text-sm">
        <Link href="/admin/site" className="text-mip-gray-700 underline underline-offset-4 hover:text-mip-purple">
          Website
        </Link>
      </p>
      <h1
        className="mip-heading text-2xl mip-double-underline inline-block pb-1"
        style={{ color: "var(--color-mip-purple)" }}
      >
        Edit {page.kind === "update" ? "update" : "page"}
      </h1>

      <PageEditor
        page={page}
        pending={pending}
        publicSiteLive={NEW_SITE_ENABLED}
        actions={{
          saveContent: saveSitePageContent,
          saveSettings: saveSitePageSettings,
          changeStatus: changeSitePageStatus,
          uploadImage: uploadSiteImageAction,
        }}
      />

      <section className="border-t border-mip-gray-200 pt-6">
        <h2 className="mip-heading text-lg" style={{ color: "var(--color-mip-purple)" }}>
          Recent saves
        </h2>
        <p className="mt-1 text-sm text-mip-gray-700">
          Every save of the page itself is kept. Drafts of a published page are not listed until
          they are published.
        </p>
        {versions.length === 0 ? (
          <p className="mt-3 text-sm text-mip-gray-700">No saves yet.</p>
        ) : (
          <ol className="mt-3 divide-y divide-mip-gray-200 border-y border-mip-gray-200 text-sm">
            {versions.map((v) => (
              <li key={v.version} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
                <span className="font-semibold text-mip-gray-900">{formatWhen(v.created_at)}</span>
                <span className="text-mip-gray-700">{STATUS_WORD[v.status] ?? v.status}</span>
                <span className="min-w-0 flex-1 truncate text-mip-gray-900">{v.title}</span>
                <span className="text-mip-gray-700">{v.edited_by_email ?? "Unknown editor"}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
