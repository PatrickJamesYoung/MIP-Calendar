import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { GONE_PAGE_HTML } from "@/lib/site/gone-page";
import {
  OLD_CALENDAR_HOST,
  SITE_ON_WWW,
  hostAfterCutover,
  isAppOnlyPath,
  isHostNeutralPath,
} from "@/lib/site/hosts";
import { getRedirectSnapshot } from "@/lib/site/redirect-snapshot";
import { mayHaveRule, resolveAddress } from "@/lib/site/redirects";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * Next.js 16 renamed middleware.ts to proxy.ts. This file runs on every
 * matched request and does three jobs:
 *
 *   1. Redirect the old canonical host (calendar.*) to the new one (app.*),
 *      preserving path and query. This must happen BEFORE the Supabase
 *      session refresh so we don't set cookies on the wrong host.
 *
 *   2. New site only: answer old addresses with one redirect or "gone", and
 *      after cutover keep public pages on www.* and admin on app.*. Does
 *      nothing while NEW_SITE_ENABLED is off.
 *
 *   3. Refresh the Supabase session cookie and guard /admin/* routes.
 *      See lib/supabase/middleware.ts for details.
 */

const OLD_HOST = "calendar.movementinfrastructureproject.org";
const NEW_HOST = "app.movementinfrastructureproject.org";

/**
 * One redirect straight to the final address (path and host together), a
 * "gone" page, or null to carry on as usual.
 */
async function answerOldAddress(
  request: NextRequest,
  host: string,
  event: NextFetchEvent
): Promise<NextResponse | null> {
  // Form posts are never redirected.
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const path = request.nextUrl.pathname;
  let target = path;

  if (!isAppOnlyPath(path) && !isHostNeutralPath(path) && mayHaveRule(path)) {
    const snapshot = await getRedirectSnapshot((work) => event.waitUntil(work));
    const outcome = resolveAddress(path, snapshot);
    if (outcome.type === "gone") {
      return new NextResponse(GONE_PAGE_HTML, {
        status: 410,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=0, must-revalidate",
        },
      });
    }
    if (outcome.type === "redirect") target = outcome.to;
  }

  // calendar.* was only ever the calendar, so its front page goes there.
  if (SITE_ON_WWW && host === OLD_CALENDAR_HOST && path === "/") target = "/calendar";

  let url: URL;
  if (target.startsWith("/")) {
    const targetHost = SITE_ON_WWW ? hostAfterCutover(host, target) : host;
    if (target === path && targetHost === host) return null;
    url = new URL(target, targetHost === host ? request.nextUrl.origin : `https://${targetHost}`);
    if (!url.search) url.search = request.nextUrl.search;
  } else {
    url = new URL(target);
  }

  const response = NextResponse.redirect(url, 301);
  // Browsers otherwise remember a 301 indefinitely, mistakes included.
  response.headers.set("Cache-Control", "public, max-age=3600");
  return response;
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  // Prefer x-forwarded-host (Vercel edge) over the raw host header.
  const forwardedHost = request.headers.get("x-forwarded-host");
  const rawHost = request.headers.get("host");
  const host = (forwardedHost ?? rawHost ?? "").toLowerCase();

  // Before the older host redirect, so calendar.* reaches www.* in one step.
  if (NEW_SITE_ENABLED && (SITE_ON_WWW || host !== OLD_HOST)) {
    const answer = await answerOldAddress(request, host, event);
    if (answer) return answer;
  }

  if (host === OLD_HOST) {
    const url = new URL(request.url);
    url.host = NEW_HOST;
    url.protocol = "https:";
    // 308 keeps the request method and is permanent — Google will remember
    // the new URL and old bookmarks/embeds will not need to be updated.
    return NextResponse.redirect(url, 308);
  }

  // Skip the Supabase session-cookie refresh for API routes.
  //
  // API routes handle their own auth (bearer tokens for /api/ingest/*,
  // Turnstile for public POSTs, service-role clients elsewhere) and never
  // read the SSR session cookie. Running updateSession() on every ingest
  // webhook, view-count beacon, and ICS download would be pure overhead
  // and can leak cookie work into responses meant for machines.
  //
  // NOTE: we still keep API paths in the matcher below so the host
  // redirect above catches any lingering `calendar.*` API traffic.
  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/")) {
    return NextResponse.next();
  }

  return await updateSession(request);
}

export const config = {
  matcher: [
    // Skip Next internals and static assets, but keep API routes in scope
    // so the host redirect above still applies.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
};
