/**
 * GET /api/calendar/events
 *
 * Every published event in the calendar's span (60 days back to a year
 * ahead), in the slim shape the calendar views use. The calendar page sends
 * only its first screen of events; the browser fetches this once the page is
 * up and swaps the full list in.
 *
 * Public data only: it reads through the anonymous client, so row-level
 * security limits it to published events. Cached briefly at the edge so a
 * busy calendar does not query the database on every visit.
 */

import { loadAllCalendarRows } from "@/lib/calendar-data";
import { createPublicClient } from "@/lib/supabase/public";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const events = await loadAllCalendarRows(createPublicClient());
    return Response.json(
      { events },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600" } }
    );
  } catch (e) {
    console.error("[calendar-api] events fetch failed:", (e as Error).message);
    return Response.json(
      { error: "The calendar could not be loaded." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
