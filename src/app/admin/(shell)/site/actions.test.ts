import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Runs the real editor actions against a small in-memory stand-in for the
 * three tables they touch. The stand-in copies the two database rules the
 * actions rely on: one page per (kind, address), and published_at being
 * set the first time a page is published.
 */

type Row = Record<string, unknown>;

const db = {
  site_pages: [] as Row[],
  site_page_drafts: [] as Row[],
};
let failNext: { table: string; op: string; message: string } | null = null;
let nextId = 1;
const uuid = () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`;

function table(name: keyof typeof db) {
  const filters: [string, unknown][] = [];
  let op: "select" | "update" | "delete" | "insert" | "upsert" = "select";
  let payload: Row = {};
  const match = (row: Row) => filters.every(([k, v]) => row[k] === v);

  function run(): { data: Row[] | null; error: { code?: string; message: string } | null } {
    if (failNext && failNext.table === name && failNext.op === op) {
      const message = failNext.message;
      failNext = null;
      return { data: null, error: { message } };
    }
    const rows = db[name];
    // Copies, as a real query returns: later writes must not change them.
    if (op === "select") return { data: rows.filter(match).map((r) => ({ ...r })), error: null };
    if (op === "delete") {
      db[name] = rows.filter((r) => !match(r));
      return { data: [], error: null };
    }
    if (op === "insert" || op === "upsert") {
      if (name === "site_pages") {
        if (rows.some((r) => r.kind === payload.kind && r.slug === payload.slug)) {
          return { data: null, error: { code: "23505", message: "duplicate key" } };
        }
        const row = { id: uuid(), published_at: null, status: "draft", ...payload };
        rows.push(row);
        return { data: [row], error: null };
      }
      const existing = rows.find((r) => r.page_id === payload.page_id);
      if (existing) Object.assign(existing, payload);
      else rows.push({ ...payload });
      return { data: [payload], error: null };
    }
    // update
    const targets = rows.filter(match);
    for (const row of targets) {
      if (
        name === "site_pages" &&
        payload.slug !== undefined &&
        rows.some((r) => r !== row && r.kind === row.kind && r.slug === payload.slug)
      ) {
        return { data: null, error: { code: "23505", message: "duplicate key" } };
      }
      Object.assign(row, payload);
      if (row.status === "published" && !row.published_at) row.published_at = "2027-01-01T00:00:00Z";
    }
    return { data: targets, error: null };
  }

  const builder = {
    select: () => builder,
    eq: (k: string, v: unknown) => {
      filters.push([k, v]);
      return builder;
    },
    update: (p: Row) => {
      op = "update";
      payload = p;
      return builder;
    },
    insert: (p: Row) => {
      op = "insert";
      payload = p;
      return builder;
    },
    upsert: (p: Row) => {
      op = "upsert";
      payload = p;
      return builder;
    },
    delete: () => {
      op = "delete";
      return builder;
    },
    maybeSingle: async () => {
      const { data, error } = run();
      return { data: data?.[0] ?? null, error };
    },
    single: async () => {
      const { data, error } = run();
      return { data: data?.[0] ?? null, error };
    },
    then: (resolve: (value: ReturnType<typeof run>) => unknown) => resolve(run()),
  };
  return builder;
}

const revalidated: string[] = [];
let signedIn = true;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: (name: keyof typeof db) => table(name) }),
}));
vi.mock("@/lib/auth", () => ({
  requireAdmin: async () => {
    if (!signedIn) throw new Error("REDIRECT:/admin/login");
    return { id: "a1", user_id: "user-1", email: "editor@example.org", display_name: null, role: "admin" };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => revalidated.push(path) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("@/lib/site-storage", () => ({
  SITE_IMAGE_MAX_BYTES: 5 * 1024 * 1024,
  SITE_IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  uploadSiteImage: async () => "https://oqnratorzgejmjqzyubi.supabase.co/storage/v1/object/public/site-images/pages/x/1.jpg",
}));

import {
  changeSitePageFromList,
  changeSitePageStatus,
  createSitePage,
  saveSitePageContent,
  saveSitePageSettings,
  uploadSiteImageAction,
} from "./actions";

const OUR_IMAGE =
  "https://oqnratorzgejmjqzyubi.supabase.co/storage/v1/object/public/site-images/pages/about/1.jpg";

function form(fields: Record<string, string | File>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

function seed(overrides: Row = {}): Row {
  const row = {
    id: uuid(),
    kind: "page",
    slug: "about-us",
    title: "About us",
    body_html: "<p>Old text</p>",
    status: "draft",
    published_at: null,
    ...overrides,
  };
  db.site_pages.push(row);
  return row;
}

beforeEach(() => {
  db.site_pages = [];
  db.site_page_drafts = [];
  revalidated.length = 0;
  failNext = null;
  signedIn = true;
});

describe("createSitePage", () => {
  it("creates a draft and goes to its editor", async () => {
    await expect(
      createSitePage(undefined, form({ kind: "page", title: "About us", slug: "about-us" }))
    ).rejects.toThrow(/REDIRECT:\/admin\/site\/0000/);
    expect(db.site_pages).toHaveLength(1);
    expect(db.site_pages[0]).toMatchObject({
      kind: "page",
      slug: "about-us",
      title: "About us",
      status: "draft",
      created_by: "user-1",
    });
  });

  it("refuses an address the app uses, and a duplicate", async () => {
    const reserved = await createSitePage(undefined, form({ kind: "page", title: "Gear", slug: "gear" }));
    expect(reserved).toMatchObject({ ok: false });
    expect(db.site_pages).toHaveLength(0);

    seed();
    const dup = await createSitePage(undefined, form({ kind: "page", title: "About", slug: "about-us" }));
    expect(dup).toMatchObject({ ok: false, fieldErrors: { slug: "Already in use" } });
    expect(db.site_pages).toHaveLength(1);
  });

  it("does nothing without an admin session", async () => {
    signedIn = false;
    await expect(
      createSitePage(undefined, form({ kind: "page", title: "About us", slug: "about-us" }))
    ).rejects.toThrow("REDIRECT:/admin/login");
    expect(db.site_pages).toHaveLength(0);
  });
});

describe("saveSitePageContent", () => {
  it("saves a draft of an unpublished page into the page itself, cleaned", async () => {
    const page = seed();
    const result = await saveSitePageContent(
      undefined,
      form({
        id: page.id as string,
        intent: "save-draft",
        title: "About MIP",
        body_html: '<h1>Who</h1><p onclick="x()">We help.</p><script>bad()</script>',
      })
    );
    expect(result).toMatchObject({ ok: true, message: "Draft saved." });
    expect(page).toMatchObject({
      title: "About MIP",
      body_html: "<h2>Who</h2><p>We help.</p>",
      status: "draft",
      published_at: null,
      updated_by: "user-1",
    });
    expect(db.site_page_drafts).toHaveLength(0);
  });

  it("publishes, and refreshes the public address", async () => {
    const page = seed();
    const result = await saveSitePageContent(
      undefined,
      form({ id: page.id as string, intent: "publish", title: "About us", body_html: "<p>New</p>" })
    );
    expect(result).toMatchObject({ ok: true, message: "Published." });
    expect(page.status).toBe("published");
    expect(page.published_at).toBeTruthy();
    expect(revalidated).toContain("/about-us");
    expect(revalidated).toContain(`/admin/site/${page.id}`);
  });

  it("holds a draft of a live page to one side and leaves the public text alone", async () => {
    const page = seed({ status: "published", published_at: "2026-12-01T00:00:00Z" });
    const result = await saveSitePageContent(
      undefined,
      form({ id: page.id as string, intent: "save-draft", title: "About us v2", body_html: "<p>Draft</p>" })
    );
    expect(result).toMatchObject({ ok: true });
    expect(page).toMatchObject({ title: "About us", body_html: "<p>Old text</p>", status: "published" });
    expect(db.site_page_drafts).toHaveLength(1);
    expect(db.site_page_drafts[0]).toMatchObject({
      page_id: page.id,
      title: "About us v2",
      body_html: "<p>Draft</p>",
    });

    // A second draft save replaces the first rather than adding a row.
    await saveSitePageContent(
      undefined,
      form({ id: page.id as string, intent: "save-draft", title: "About us v3", body_html: "<p>Draft 3</p>" })
    );
    expect(db.site_page_drafts).toHaveLength(1);
    expect(db.site_page_drafts[0].title).toBe("About us v3");
  });

  it("publishing changes replaces the public text and clears the held draft", async () => {
    const page = seed({ status: "published", published_at: "2026-12-01T00:00:00Z" });
    db.site_page_drafts.push({ page_id: page.id, title: "Stale", body_html: "<p>Stale</p>" });
    const result = await saveSitePageContent(
      undefined,
      form({ id: page.id as string, intent: "publish", title: "About us v2", body_html: "<p>Final</p>" })
    );
    expect(result).toMatchObject({ ok: true, message: "Changes published." });
    expect(page).toMatchObject({ title: "About us v2", body_html: "<p>Final</p>", status: "published" });
    expect(page.published_at).toBe("2026-12-01T00:00:00Z");
    expect(db.site_page_drafts).toHaveLength(0);
  });

  it("will not publish an image without a description, but will save it as a draft", async () => {
    const page = seed();
    const body = `<p>Hi</p><img src="${OUR_IMAGE}" alt="">`;
    const blocked = await saveSitePageContent(
      undefined,
      form({ id: page.id as string, intent: "publish", title: "About us", body_html: body })
    );
    expect(blocked).toMatchObject({ ok: false });
    expect(page.status).toBe("draft");
    expect(page.body_html).toBe("<p>Old text</p>");

    const saved = await saveSitePageContent(
      undefined,
      form({ id: page.id as string, intent: "save-draft", title: "About us", body_html: body })
    );
    expect(saved).toMatchObject({ ok: true });
    expect(page.body_html).toContain(OUR_IMAGE);
  });

  it("rejects an empty title and a missing page", async () => {
    const page = seed();
    const noTitle = await saveSitePageContent(
      undefined,
      form({ id: page.id as string, intent: "publish", title: "  ", body_html: "<p>x</p>" })
    );
    expect(noTitle).toMatchObject({ ok: false });
    expect((noTitle as { fieldErrors: Record<string, string> }).fieldErrors.title).toBeTruthy();
    expect(page.status).toBe("draft");

    const gone = await saveSitePageContent(
      undefined,
      form({ id: "00000000-0000-4000-8000-999999999999", intent: "publish", title: "x", body_html: "" })
    );
    expect(gone).toMatchObject({ ok: false, error: "This page no longer exists." });
  });

  it("reports a database failure instead of claiming success", async () => {
    const page = seed();
    failNext = { table: "site_pages", op: "update", message: "permission denied" };
    const result = await saveSitePageContent(
      undefined,
      form({ id: page.id as string, intent: "publish", title: "About us", body_html: "<p>x</p>" })
    );
    expect(result).toMatchObject({ ok: false });
    expect((result as { error: string }).error).toContain("permission denied");
    expect(page.status).toBe("draft");
  });
});

describe("saveSitePageSettings", () => {
  it("saves settings and stores blanks as empty", async () => {
    const page = seed();
    const result = await saveSitePageSettings(
      undefined,
      form({
        id: page.id as string,
        slug: "about-us",
        summary: "  Who we are.  ",
        seo_title: "",
        seo_description: "",
        hero_image_url: OUR_IMAGE,
        hero_image_alt: "Volunteers at a rally",
        noindex: "on",
      })
    );
    expect(result).toMatchObject({ ok: true, message: "Settings saved." });
    expect(page).toMatchObject({
      summary: "Who we are.",
      seo_title: null,
      hero_image_url: OUR_IMAGE,
      hero_image_alt: "Volunteers at a rally",
      noindex: true,
      kind: "page",
      title: "About us",
    });
  });

  it("tells the editor when a public address has moved, and refreshes both", async () => {
    const page = seed({ status: "published", published_at: "2026-12-01T00:00:00Z" });
    const result = await saveSitePageSettings(undefined, form({ id: page.id as string, slug: "about" }));
    expect(result).toMatchObject({ ok: true });
    expect((result as { message: string }).message).toContain("/about-us now forwards to /about");
    expect(page.slug).toBe("about");
    expect(revalidated).toEqual(expect.arrayContaining(["/about", "/about-us"]));
  });

  it("rejects a taken or reserved address and a lead image with no description", async () => {
    const page = seed();
    seed({ slug: "contact-us" });
    const taken = await saveSitePageSettings(undefined, form({ id: page.id as string, slug: "contact-us" }));
    expect(taken).toMatchObject({ ok: false, fieldErrors: { slug: "Already in use" } });
    const reserved = await saveSitePageSettings(undefined, form({ id: page.id as string, slug: "calendar" }));
    expect(reserved).toMatchObject({ ok: false });
    const noAlt = await saveSitePageSettings(
      undefined,
      form({ id: page.id as string, slug: "about-us", hero_image_url: OUR_IMAGE })
    );
    expect(noAlt).toMatchObject({ ok: false });
    expect(page.slug).toBe("about-us");
    expect(page.hero_image_url).toBeUndefined();
  });
});

describe("changeSitePageStatus", () => {
  it("unpublishing keeps held-back edits as the working copy", async () => {
    const page = seed({ status: "published", published_at: "2026-12-01T00:00:00Z" });
    db.site_page_drafts.push({ page_id: page.id, title: "Newer", body_html: "<p>Newer</p>" });
    const result = await changeSitePageStatus(undefined, form({ id: page.id as string, op: "unpublish" }));
    expect(result).toMatchObject({ ok: true });
    expect(page).toMatchObject({ status: "draft", title: "Newer", body_html: "<p>Newer</p>" });
    expect(db.site_page_drafts).toHaveLength(0);
    expect(revalidated).toContain("/about-us");
  });

  it("discards a held draft without touching the public text", async () => {
    const page = seed({ status: "published", published_at: "2026-12-01T00:00:00Z" });
    db.site_page_drafts.push({ page_id: page.id, title: "Newer", body_html: "<p>Newer</p>" });
    const result = await changeSitePageStatus(undefined, form({ id: page.id as string, op: "discard-draft" }));
    expect(result).toMatchObject({ ok: true });
    expect(page).toMatchObject({ status: "published", title: "About us", body_html: "<p>Old text</p>" });
    expect(db.site_page_drafts).toHaveLength(0);
  });

  it("archives and restores", async () => {
    const page = seed({ status: "published", published_at: "2026-12-01T00:00:00Z" });
    await changeSitePageStatus(undefined, form({ id: page.id as string, op: "archive" }));
    expect(page.status).toBe("archived");
    const result = await changeSitePageStatus(undefined, form({ id: page.id as string, op: "restore" }));
    expect(result).toMatchObject({ ok: true });
    expect(page.status).toBe("draft");
  });

  it("deletes only a page that was never public", async () => {
    const live = seed({ status: "draft", published_at: "2026-12-01T00:00:00Z" });
    const refused = await changeSitePageStatus(undefined, form({ id: live.id as string, op: "delete" }));
    expect(refused).toMatchObject({ ok: false });
    expect(db.site_pages).toHaveLength(1);

    const fresh = seed({ slug: "scratch" });
    await expect(
      changeSitePageStatus(undefined, form({ id: fresh.id as string, op: "delete" }))
    ).rejects.toThrow("REDIRECT:/admin/site");
    expect(db.site_pages.map((r) => r.slug)).toEqual(["about-us"]);
  });

  it("rejects an unknown action", async () => {
    const page = seed();
    expect(await changeSitePageStatus(undefined, form({ id: page.id as string, op: "nuke" }))).toMatchObject({
      ok: false,
    });
  });
});

describe("changeSitePageFromList", () => {
  const press = (page: Row, op: string) =>
    changeSitePageFromList(undefined, form({ id: page.id as string, op }));

  it("publishes a draft as saved, names it, and refreshes its public address", async () => {
    const page = seed({ kind: "update", slug: "newsies", title: "Newsies", body_html: "<p>Saved text</p>" });
    const result = await press(page, "publish");
    expect(result).toMatchObject({ ok: true, message: "Published \u201cNewsies\u201d." });
    expect(page).toMatchObject({ status: "published", body_html: "<p>Saved text</p>", updated_by: "user-1" });
    expect(page.published_at).toBeTruthy();
    expect(revalidated).toEqual(expect.arrayContaining(["/admin/site", "/updates/newsies", "/updates"]));
  });

  it("keeps the original date of a post that already has one", async () => {
    const page = seed({ kind: "update", slug: "intro", published_at: "2024-03-26T16:00:00Z" });
    await press(page, "publish");
    expect(page).toMatchObject({ status: "published", published_at: "2024-03-26T16:00:00Z" });
  });

  it("will not publish an image without a description, or a page with no title", async () => {
    const bare = seed({ body_html: `<p>Hi</p><img src="${OUR_IMAGE}">` });
    const refused = await press(bare, "publish");
    expect(refused).toMatchObject({ ok: false });
    expect((refused as { error: string }).error).toContain("one image has no description");
    expect(bare.status).toBe("draft");

    const untitled = seed({ slug: "untitled", title: " " });
    expect(await press(untitled, "publish")).toMatchObject({ ok: false });
    expect(untitled.status).toBe("draft");
  });

  it("leaves a live page's held-back edits alone, and will not publish an archived page", async () => {
    const live = seed({ status: "published", published_at: "2026-12-01T00:00:00Z" });
    db.site_page_drafts.push({ page_id: live.id, title: "Newer", body_html: "<p>Newer</p>" });
    expect(await press(live, "publish")).toMatchObject({ ok: false });
    expect(live).toMatchObject({ title: "About us", body_html: "<p>Old text</p>" });
    expect(db.site_page_drafts).toHaveLength(1);

    const shelved = seed({ slug: "shelved", status: "archived" });
    expect(await press(shelved, "publish")).toMatchObject({ ok: false });
    expect(shelved.status).toBe("archived");
  });

  it("archives a draft and a live page, and restores", async () => {
    const draft = seed({ title: "Draft one" });
    const archived = await press(draft, "archive");
    expect(archived).toMatchObject({ ok: true });
    expect((archived as { message: string }).message).toContain("\u201cDraft one\u201d");
    expect(draft.status).toBe("archived");

    const live = seed({ slug: "live", status: "published", published_at: "2026-12-01T00:00:00Z" });
    const taken = await press(live, "archive");
    expect((taken as { message: string }).message).toContain("Visitors can no longer open it");
    expect(live.status).toBe("archived");
    expect(revalidated).toContain("/live");

    expect(await press(draft, "restore")).toMatchObject({ ok: true, message: "Restored \u201cDraft one\u201d as a draft." });
    expect(draft.status).toBe("draft");
  });

  it("reports a database failure instead of claiming success", async () => {
    const page = seed();
    failNext = { table: "site_pages", op: "update", message: "connection lost" };
    const result = await press(page, "publish");
    expect(result).toMatchObject({ ok: false });
    expect((result as { error: string }).error).toContain("connection lost");
    expect(page.status).toBe("draft");
  });

  it("rejects a missing page, an unknown action, and anyone who is not an admin", async () => {
    expect(
      await changeSitePageFromList(undefined, form({ id: "00000000-0000-4000-8000-999999999999", op: "publish" }))
    ).toMatchObject({ ok: false });
    expect(await changeSitePageFromList(undefined, form({ id: "not-an-id", op: "publish" }))).toMatchObject({
      ok: false,
    });
    const page = seed();
    expect(await press(page, "delete")).toMatchObject({ ok: false });
    expect(db.site_pages).toHaveLength(1);

    signedIn = false;
    await expect(press(page, "publish")).rejects.toThrow("REDIRECT:/admin/login");
    expect(page.status).toBe("draft");
  });
});

describe("uploadSiteImageAction", () => {
  it("accepts a small image and rejects other files", async () => {
    const good = new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" });
    expect(await uploadSiteImageAction(form({ file: good, scope: "about-us" }))).toMatchObject({ ok: true });

    const pdf = new File([new Uint8Array(10)], "a.pdf", { type: "application/pdf" });
    expect(await uploadSiteImageAction(form({ file: pdf }))).toMatchObject({ ok: false });

    const svg = new File(["<svg/>"], "a.svg", { type: "image/svg+xml" });
    expect(await uploadSiteImageAction(form({ file: svg }))).toMatchObject({ ok: false });

    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "b.jpg", { type: "image/jpeg" });
    expect(await uploadSiteImageAction(form({ file: big }))).toMatchObject({ ok: false });

    expect(await uploadSiteImageAction(new FormData())).toMatchObject({ ok: false });
  });

  it("does nothing without an admin session", async () => {
    signedIn = false;
    const good = new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" });
    await expect(uploadSiteImageAction(form({ file: good }))).rejects.toThrow("REDIRECT:/admin/login");
  });
});
