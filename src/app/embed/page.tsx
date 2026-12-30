import { CalendarShell } from "@/components/calendar-shell";
import { createPublicClient } from "@/lib/supabase/public";
import { loadCalendarFirstScreen } from "@/lib/calendar-data";

// Embed-only view of the calendar. Uses the same data loading as /calendar
// (first screen with the page, the rest fetched by the browser; same 60-day-back
// to one-year-ahead span, same published filter), but renders only CalendarShell —
// no SiteHeader, no SiteFooter, no navigation. Designed for use in an
// <iframe> from movementinfrastructureproject.org/calendar.

export const dynamic = "force-dynamic";

export default async function EmbedPage() {
  const { rows, overlays, eventTypes } = await loadCalendarFirstScreen(
    createPublicClient(),
    "embed"
  );
  return <CalendarShell events={rows} overlays={overlays} eventTypes={eventTypes} loadRest />;
}
