import type { SupabaseClient } from "@supabase/supabase-js";
import type { OverlayCalendar } from "./types";
import {
  CALENDAR_EVENT_TYPE_COLUMNS,
  CALENDAR_FIRST_LOAD,
  CALENDAR_LIST_COLUMNS,
  calendarWindow,
  mergeCalendarRows,
  type CalendarEventType,
  type CalendarListRow,
} from "./calendar-list";

/**
 * Database reads for the public calendar.
 *
 * The page itself carries only what the first screen needs: the next
 * CALENDAR_FIRST_LOAD events and anything featured. The browser then asks
 * /api/calendar/events for the whole span (60 days back to a year ahead) and
 * swaps it in, so the past days of the month view and the far end of the
 * feed fill in a moment later without holding up the first paint.
 */

export interface CalendarFirstLoad {
  rows: CalendarListRow[];
  overlays: OverlayCalendar[];
  eventTypes: CalendarEventType[];
}

/** Everything the page needs to draw its first screen. `tag` labels log lines. */
export async function loadCalendarFirstScreen(
  supabase: SupabaseClient,
  tag: string,
  now: Date = new Date()
): Promise<CalendarFirstLoad> {
  const { end } = calendarWindow(now);
  const nowIso = now.toISOString();
  const upcoming = () =>
    supabase
      .from("events")
      .select(CALENDAR_LIST_COLUMNS)
      .eq("status", "published")
      .gte("starts_at", nowIso)
      .lte("starts_at", end.toISOString())
      .order("starts_at", { ascending: true });

  const [overlays, next, featured, eventTypes] = await Promise.all([
    supabase.from("overlay_calendars").select("*").order("sort_order"),
    upcoming().limit(CALENDAR_FIRST_LOAD),
    upcoming().eq("is_featured", true).limit(30),
    supabase.from("event_types").select(CALENDAR_EVENT_TYPE_COLUMNS),
  ]);

  // Fail loudly to the console on real errors so we can spot them in Vercel
  // logs. Public users see the empty state, not fake sample events.
  if (overlays.error) console.error(`[${tag}] overlays fetch failed:`, overlays.error);
  if (next.error) console.error(`[${tag}] events fetch failed:`, next.error);
  if (featured.error) console.error(`[${tag}] featured events fetch failed:`, featured.error);
  if (eventTypes.error) console.error(`[${tag}] event types fetch failed:`, eventTypes.error);

  return {
    rows: mergeCalendarRows(
      (next.data ?? []) as unknown as CalendarListRow[],
      (featured.data ?? []) as unknown as CalendarListRow[]
    ),
    overlays: (overlays.data ?? []) as OverlayCalendar[],
    eventTypes: (eventTypes.data ?? []) as CalendarEventType[],
  };
}

/** Every published event in the calendar's span. Throws on a database error. */
export async function loadAllCalendarRows(
  supabase: SupabaseClient,
  now: Date = new Date()
): Promise<CalendarListRow[]> {
  const { start, end } = calendarWindow(now);
  const { data, error } = await supabase
    .from("events")
    .select(CALENDAR_LIST_COLUMNS)
    .eq("status", "published")
    .gte("starts_at", start.toISOString())
    .lte("starts_at", end.toISOString())
    .order("starts_at", { ascending: true })
    .limit(2000);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as CalendarListRow[];
}
