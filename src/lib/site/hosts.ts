/**
 * Which web address each part of the site lives on.
 *
 * Today everything is on app.* and www.* is still Squarespace. At cutover
 * the public pages move to www.*; admin and sign-in stay on app.*.
 *
 * The move has its own switch, separate from NEW_SITE_ENABLED, because it
 * must not be turned on until www.* actually points at this app. Turning it
 * on earlier would send every visitor to Squarespace.
 */
export const WWW_HOST = "www.movementinfrastructureproject.org";
export const APEX_HOST = "movementinfrastructureproject.org";
export const APP_HOST = "app.movementinfrastructureproject.org";
export const OLD_CALENDAR_HOST = "calendar.movementinfrastructureproject.org";

/** Set NEXT_PUBLIC_SITE_ON_WWW=1 at cutover, once www.* points here. */
export const SITE_ON_WWW = process.env.NEXT_PUBLIC_SITE_ON_WWW === "1";

/** Where public pages live right now, for the sitemap and robots.txt. */
export const PUBLIC_ORIGIN = `https://${SITE_ON_WWW ? WWW_HOST : APP_HOST}`;

function isUnder(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

/** Admin and sign-in: only ever on app.*, where the session cookie is set. */
export function isAppOnlyPath(path: string): boolean {
  return isUnder(path, "/admin") || isUnder(path, "/auth");
}

/**
 * Answered on whichever host was asked, never moved: background routes,
 * calendar feeds people have already subscribed to, and pages other sites
 * show in a frame.
 */
export function isHostNeutralPath(path: string): boolean {
  return (
    isUnder(path, "/api") ||
    isUnder(path, "/embed") ||
    path.startsWith("/_next/") ||
    path === "/calendar.ics" ||
    /^\/e\/[^/]+\/ics$/.test(path)
  );
}

/**
 * The host a path should be served from once public pages are on www.*.
 * Hosts we do not manage here (previews, localhost) are left alone.
 */
export function hostAfterCutover(host: string, path: string): string {
  if (![WWW_HOST, APEX_HOST, APP_HOST, OLD_CALENDAR_HOST].includes(host)) return host;
  if (isAppOnlyPath(path)) return APP_HOST;
  if (isHostNeutralPath(path)) {
    if (host === OLD_CALENDAR_HOST) return APP_HOST;
    return host === APEX_HOST ? WWW_HOST : host;
  }
  return WWW_HOST;
}
