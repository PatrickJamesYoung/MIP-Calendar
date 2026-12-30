import { PUBLIC_ORIGIN } from "@/lib/site/hosts";

/**
 * Canonical identity of the public site, used for canonical URLs, the
 * sitemap, structured data, and share cards.
 *
 * Fixed at build time rather than taken from the request host: the app is
 * also reachable on preview and *.vercel.app hosts, and every one of those
 * copies must point search engines at the same canonical address. It is
 * app.* today and moves to www.* with NEXT_PUBLIC_SITE_ON_WWW (lib/site/hosts.ts).
 *
 * Use this for links to public pages. Admin links, sign-in and background
 * callbacks stay on app.* (NEXT_PUBLIC_SITE_URL / APP_HOST).
 */
export const SITE_URL = PUBLIC_ORIGIN;
export const SITE_NAME = "MIP Movement Calendar";
export const ORG_NAME = "Movement Infrastructure Project";
export const ORG_URL = "https://www.movementinfrastructureproject.org";

/** Search landing pages for overlay calendars, keyed by overlay slug. */
export const OVERLAY_LANDING_PAGES: Record<
  string,
  { path: string; label: string }
> = {
  congressional: {
    path: "/congressional-schedule",
    label: "Congressional Schedule",
  },
  scotus: { path: "/supreme-court", label: "Supreme Court Calendar" },
};

export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Serialize structured data for an inline <script> tag. Escaping "<" keeps
 * event text such as "</script>" from ending the tag early.
 */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
