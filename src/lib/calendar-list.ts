import type { CalendarEvent, EventType, OverlayCalendar } from "./types";

/**
 * The slimmed-down event the public calendar views work with.
 *
 * The calendar page sends several hundred events to the browser in one go.
 * Sending whole rows (about thirty columns, with the calendar and event type
 * repeated inside every one) made that close to a megabyte. The views only
 * read the fields below, so that is all the page asks the database for.
 */
export type CalendarListEvent = Pick<
  CalendarEvent,
  | "id"
  | "title"
  | "slug"
  | "starts_at"
  | "ends_at"
  | "all_day"
  | "timezone"
  | "location_type"
  | "location_text"
  | "image_url"
  | "host_org"
  | "overlay_calendar_id"
  | "event_type_id"
  | "is_featured"
  | "featured_until"
  | "featured_sort_order"
> & {
  overlay_calendar?: OverlayCalendar;
  event_type?: CalendarEventType;
};

/** What a calendar card shows about an event type. */
export type CalendarEventType = Pick<EventType, "id" | "name" | "color">;

/** A row as it comes back from the database: no calendar or type attached. */
export type CalendarListRow = Omit<CalendarListEvent, "overlay_calendar" | "event_type">;

/** Columns to request for the calendar views. Keep in step with CalendarListEvent. */
export const CALENDAR_LIST_COLUMNS = [
  "id",
  "title",
  "slug",
  "starts_at",
  "ends_at",
  "all_day",
  "timezone",
  "location_type",
  "location_text",
  "image_url",
  "host_org",
  "overlay_calendar_id",
  "event_type_id",
  "is_featured",
  "featured_until",
  "featured_sort_order",
].join(",");

export const CALENDAR_EVENT_TYPE_COLUMNS = "id,name,color";

/**
 * Put each event's calendar and type back on it. The page sends the eight or
 * so calendars and the event types once; this joins them up in the browser.
 * An event whose calendar or type is not in the lists is left without one,
 * which the views already handle.
 */
export function attachCalendars(
  rows: CalendarListRow[],
  overlays: OverlayCalendar[],
  eventTypes: CalendarEventType[]
): CalendarListEvent[] {
  return createCalendarAttacher(overlays, eventTypes)(rows);
}

/**
 * The same join, remembered per row: handing the attacher a row it has seen
 * before returns the very same event object. When the full calendar replaces
 * the first screen, the events already on screen are then unchanged as far
 * as React is concerned, and their cards are not drawn again.
 */
export function createCalendarAttacher(
  overlays: OverlayCalendar[],
  eventTypes: CalendarEventType[]
): (rows: CalendarListRow[]) => CalendarListEvent[] {
  const overlayById = new Map(overlays.map((o) => [o.id, o]));
  const typeById = new Map(eventTypes.map((t) => [t.id, t]));
  const seen = new WeakMap<CalendarListRow, CalendarListEvent>();
  return (rows) =>
    rows.map((row) => {
      const known = seen.get(row);
      if (known) return known;
      const event: CalendarListEvent = { ...row };
      const overlay = row.overlay_calendar_id ? overlayById.get(row.overlay_calendar_id) : undefined;
      const type = row.event_type_id ? typeById.get(row.event_type_id) : undefined;
      if (overlay) event.overlay_calendar = overlay;
      if (type) event.event_type = type;
      seen.set(row, event);
      return event;
    });
}

/** How many upcoming events travel with the page itself. */
export const CALENDAR_FIRST_LOAD = 60;

/** Where the browser fetches the rest of the calendar from. */
export const CALENDAR_EVENTS_ENDPOINT = "/api/calendar/events";

/**
 * Join two lists of rows into one, in start order, keeping the first copy of
 * any event that appears in both.
 */
export function mergeCalendarRows(...lists: CalendarListRow[][]): CalendarListRow[] {
  const seen = new Set<string>();
  const merged: CalendarListRow[] = [];
  for (const list of lists) {
    for (const row of list) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      merged.push(row);
    }
  }
  return merged.sort((a, b) =>
    a.starts_at < b.starts_at ? -1 : a.starts_at > b.starts_at ? 1 : 0
  );
}

/** The span of dates the calendar holds: 60 days back to one year ahead. */
export function calendarWindow(now: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(now);
  start.setDate(start.getDate() - 60);
  const end = new Date(now);
  end.setFullYear(end.getFullYear() + 1);
  return { start, end };
}
