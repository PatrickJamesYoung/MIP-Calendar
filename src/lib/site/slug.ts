/**
 * Addresses for editable website pages (site_pages).
 *
 * A page is served at /<slug>; an update (post) at /updates/<slug>.
 * Slugs match the check constraint on site_pages.slug:
 *   ^[a-z0-9]+(?:-[a-z0-9]+)*$   (1 to 120 characters)
 *
 * Pure functions only, so the editor can use them in the browser.
 */

export type PageKind = "page" | "update";

export const SITE_SLUG_MAX_LEN = 120;

/**
 * Top-level addresses a page may not take, because the app itself answers
 * there (or will). A page saved at one of these would never be shown.
 * slug.test.ts fails if a folder is added under src/app without being
 * listed here.
 */
export const RESERVED_PAGE_SLUGS: ReadonlySet<string> = new Set([
  // Routes that exist today
  "admin",
  "api",
  "auth",
  "calendar",
  "congressional-schedule",
  "daybook",
  "e",
  "embed",
  "fonts",
  "gear",
  "og",
  "reservations",
  "spaces",
  "submit",
  "subscribe",
  "supreme-court",
  "this-week",
  // Files and folders served from the site root
  "brand",
  "favicon",
  "robots",
  "site",
  "sitemap",
  // Built as coded pages during the migration, not as editable ones
  "contact",
  "donate",
  "pay-an-invoice",
  "space",
  "updates",
  // Would be confusing as a page address
  "home",
  "index",
]);

export function slugifyForSite(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SITE_SLUG_MAX_LEN)
    .replace(/-+$/g, "");
}

export function isValidSiteSlug(slug: string): boolean {
  return (
    slug.length >= 1 &&
    slug.length <= SITE_SLUG_MAX_LEN &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
  );
}

/** Only top-level pages can collide with app routes; updates live under /updates/. */
export function isReservedSlug(kind: PageKind, slug: string): boolean {
  return kind === "page" && RESERVED_PAGE_SLUGS.has(slug);
}

/** Public path of a page. Mirrors site_page_path() in the database. */
export function pagePath(kind: PageKind, slug: string): string {
  return kind === "update" ? `/updates/${slug}` : `/${slug}`;
}
