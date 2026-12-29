import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import path from "node:path";
import {
  RESERVED_PAGE_SLUGS,
  isReservedSlug,
  isValidSiteSlug,
  pagePath,
  slugifyForSite,
} from "./slug";
import { pageContentSchema, pageSettingsSchema, fieldErrorsFrom } from "./schema";
import { displayStatus, planContentSave } from "./status";
import { imagesMissingAlt, pageTextExcerpt, sanitizePageHtml } from "./html";

const OUR_IMAGE =
  "https://oqnratorzgejmjqzyubi.supabase.co/storage/v1/object/public/site-images/pages/about/1-abc.jpg";

describe("page addresses", () => {
  it("builds the public path for each kind", () => {
    expect(pagePath("page", "about-us")).toBe("/about-us");
    expect(pagePath("update", "spring-news")).toBe("/updates/spring-news");
  });

  it("turns a title into an address", () => {
    expect(slugifyForSite("  Gear in the Streets!  ")).toBe("gear-in-the-streets");
    expect(slugifyForSite("Café & Résumé")).toBe("cafe-resume");
    expect(slugifyForSite("---")).toBe("");
  });

  it("accepts only lowercase words joined by single hyphens", () => {
    expect(isValidSiteSlug("about-us")).toBe(true);
    expect(isValidSiteSlug("About")).toBe(false);
    expect(isValidSiteSlug("a--b")).toBe(false);
    expect(isValidSiteSlug("-a")).toBe(false);
    expect(isValidSiteSlug("")).toBe(false);
    expect(isValidSiteSlug("a".repeat(121))).toBe(false);
  });

  it("reserves app routes for pages but not for updates", () => {
    expect(isReservedSlug("page", "calendar")).toBe(true);
    expect(isReservedSlug("page", "updates")).toBe(true);
    expect(isReservedSlug("update", "calendar")).toBe(false);
    expect(isReservedSlug("page", "about-us")).toBe(false);
  });

  it("reserves every top-level route folder in the app", () => {
    const appDir = path.join(process.cwd(), "src", "app");
    const folders = readdirSync(appDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      // Route groups and dynamic segments are not addresses.
      .filter((name) => !name.startsWith("(") && !name.startsWith("["))
      // "calendar.ics" can never match a slug, which has no dots.
      .filter((name) => isValidSiteSlug(name));
    const missing = folders.filter((name) => !RESERVED_PAGE_SLUGS.has(name));
    expect(missing).toEqual([]);
  });
});

describe("page validation", () => {
  const settings = {
    kind: "page" as const,
    slug: "about-us",
    summary: "",
    seo_title: "",
    seo_description: "",
    hero_image_url: "",
    hero_image_alt: "",
    noindex: false,
  };

  it("accepts a minimal page and stores blanks as null", () => {
    const parsed = pageSettingsSchema.parse(settings);
    expect(parsed.summary).toBeNull();
    expect(parsed.hero_image_url).toBeNull();
    expect(pageContentSchema.parse({ title: "  About  ", body_html: "<p>Hi</p>" }).title).toBe(
      "About"
    );
  });

  it("rejects an address the app already uses", () => {
    const result = pageSettingsSchema.safeParse({ ...settings, slug: "gear" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrorsFrom(result.error.issues).slug).toContain("already used");
    }
    expect(pageSettingsSchema.safeParse({ ...settings, kind: "update", slug: "gear" }).success).toBe(
      true
    );
  });

  it("requires a description for a lead image", () => {
    const result = pageSettingsSchema.safeParse({ ...settings, hero_image_url: OUR_IMAGE });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrorsFrom(result.error.issues).hero_image_alt).toBeTruthy();
    }
    expect(
      pageSettingsSchema.safeParse({
        ...settings,
        hero_image_url: OUR_IMAGE,
        hero_image_alt: "Volunteers loading a van",
      }).success
    ).toBe(true);
  });

  it("rejects a lead image hosted somewhere else", () => {
    const result = pageSettingsSchema.safeParse({
      ...settings,
      hero_image_url: "https://example.com/photo.jpg",
      hero_image_alt: "A photo",
    });
    expect(result.success).toBe(false);
  });

  it("enforces the search title and description limits", () => {
    expect(pageSettingsSchema.safeParse({ ...settings, seo_title: "x".repeat(71) }).success).toBe(
      false
    );
    expect(
      pageSettingsSchema.safeParse({ ...settings, seo_description: "x".repeat(201) }).success
    ).toBe(false);
    expect(pageContentSchema.safeParse({ title: "", body_html: "" }).success).toBe(false);
    expect(pageContentSchema.safeParse({ title: "x".repeat(201), body_html: "" }).success).toBe(
      false
    );
  });
});

describe("draft and publish", () => {
  it("writes straight to the page while it has never been public", () => {
    expect(planContentSave("draft", "save-draft")).toEqual([
      { op: "update-page", setPublished: false },
    ]);
    expect(planContentSave("archived", "save-draft")).toEqual([
      { op: "update-page", setPublished: false },
    ]);
  });

  it("holds edits to a live page to one side", () => {
    expect(planContentSave("published", "save-draft")).toEqual([{ op: "upsert-pending-draft" }]);
  });

  it("publishing updates the page and clears the held draft", () => {
    for (const status of ["draft", "published", "archived"] as const) {
      expect(planContentSave(status, "publish")).toEqual([
        { op: "update-page", setPublished: true },
        { op: "delete-pending-draft" },
      ]);
    }
  });

  it("describes status in plain terms", () => {
    expect(displayStatus("published", true)).toBe("published-with-changes");
    expect(displayStatus("published", false)).toBe("published");
    expect(displayStatus("draft", false)).toBe("draft");
    expect(displayStatus("archived", true)).toBe("archived");
  });
});

describe("page HTML cleaning", () => {
  it("removes scripts, styles, frames, and inline handlers", () => {
    const dirty =
      '<p onclick="steal()" style="color:red">Hello</p><script>alert(1)</script>' +
      '<iframe src="https://evil.example"></iframe><style>p{display:none}</style>';
    expect(sanitizePageHtml(dirty)).toBe("<p>Hello</p>");
  });

  it("drops javascript: links but keeps ordinary ones", () => {
    expect(sanitizePageHtml('<a href="javascript:alert(1)">x</a>')).toBe("<a>x</a>");
    expect(sanitizePageHtml('<a href="/gear" target="_blank">Borrow gear</a>')).toBe(
      '<a href="/gear">Borrow gear</a>'
    );
    expect(sanitizePageHtml('<a href="https://example.org">Example</a>')).toBe(
      '<a href="https://example.org" rel="noopener">Example</a>'
    );
    expect(sanitizePageHtml('<a href="mailto:info@example.org">Email</a>')).toBe(
      '<a href="mailto:info@example.org">Email</a>'
    );
  });

  it("keeps the page title as the only top-level heading", () => {
    expect(sanitizePageHtml("<h1>Section</h1><h5>Small</h5>")).toBe("<h2>Section</h2><h4>Small</h4>");
  });

  it("removes images hosted elsewhere", () => {
    expect(sanitizePageHtml('<p>Hi</p><img src="https://example.com/a.jpg" alt="x">')).toBe(
      "<p>Hi</p>"
    );
    expect(sanitizePageHtml('<img src="data:image/png;base64,AAAA" alt="x">')).toBe("");
    expect(sanitizePageHtml('<img src="http://oqnratorzgejmjqzyubi.supabase.co/storage/v1/object/public/a.jpg">')).toBe("");
  });

  it("stores our images with their original address", () => {
    const stored = sanitizePageHtml(
      `<img src="${OUR_IMAGE}" alt="Radios on a table" width="1600" height="900" srcset="https://evil.example/x 1x" onerror="x()">`,
      "store"
    );
    expect(stored).toBe(
      `<img src="${OUR_IMAGE}" alt="Radios on a table" width="1600" height="900" />`
    );
  });

  it("shows our images at a size that fits the screen", () => {
    const shown = sanitizePageHtml(
      `<img src="${OUR_IMAGE}" alt="Radios on a table" width="1600" height="900">`
    );
    expect(shown).toContain("/_next/image?url=");
    expect(shown).toContain("srcset=");
    expect(shown).toContain('loading="lazy"');
    expect(shown).toContain('alt="Radios on a table"');
    expect(shown).toContain('width="1600"');
    expect(shown).not.toContain(`src="${OUR_IMAGE}"`);
  });

  it("cleaning is stable: storing then showing equals showing", () => {
    const source = `<h1>T</h1><p>A <strong>b</strong></p><img src="${OUR_IMAGE}" alt="x">`;
    expect(sanitizePageHtml(sanitizePageHtml(source, "store"))).toBe(sanitizePageHtml(source));
    const stored = sanitizePageHtml(source, "store");
    expect(sanitizePageHtml(stored, "store")).toBe(stored);
  });

  it("lets a shown table take keyboard focus, and stores it plain", () => {
    const table = '<table tabindex="5" onclick="x()"><tbody><tr><td>A</td></tr></tbody></table>';
    expect(sanitizePageHtml(table, "store")).toBe("<table><tbody><tr><td>A</td></tr></tbody></table>");
    expect(sanitizePageHtml(table, "display")).toBe(
      '<table tabindex="0"><tbody><tr><td>A</td></tr></tbody></table>'
    );
  });

  it("counts images with no description", () => {
    expect(
      imagesMissingAlt(`<img src="${OUR_IMAGE}" alt=""><img src="${OUR_IMAGE}" alt="ok"><img src="${OUR_IMAGE}">`)
    ).toBe(2);
    expect(imagesMissingAlt("<p>No images</p>")).toBe(0);
  });

  it("makes a plain-text excerpt", () => {
    expect(pageTextExcerpt("<h2>Hi</h2><p>Tom &amp; Ann</p>")).toBe("Hi Tom & Ann");
    const long = pageTextExcerpt(`<p>${"word ".repeat(100)}</p>`, 50);
    expect(long.length).toBeLessThanOrEqual(51);
    expect(long.endsWith("…")).toBe(true);
  });
});
