import { describe, expect, it } from "vitest";
import {
  calendarWindow,
  createCalendarAttacher,
  mergeCalendarRows,
  CALENDAR_LIST_COLUMNS,
  attachCalendars,
  type CalendarListRow,
} from "./calendar-list";
import type { OverlayCalendar } from "./types";

const overlay: OverlayCalendar = {
  id: "o1",
  name: "Movement Calendar",
  slug: "movement",
  color: "#3D2877",
  default_visible: true,
  sort_order: 1,
  description: null,
};

function row(over: Partial<CalendarListRow> = {}): CalendarListRow {
  return {
    id: "e1",
    title: "Rally",
    slug: "rally",
    starts_at: "2027-01-05T18:00:00Z",
    ends_at: null,
    all_day: false,
    timezone: "America/New_York",
    location_type: null,
    location_text: null,
    image_url: null,
    host_org: null,
    overlay_calendar_id: "o1",
    event_type_id: "t1",
    is_featured: false,
    featured_until: null,
    featured_sort_order: null,
    ...over,
  };
}

describe("attachCalendars", () => {
  it("puts the calendar and type on each event", () => {
    const [event] = attachCalendars([row()], [overlay], [{ id: "t1", name: "Action", color: null }]);
    expect(event.overlay_calendar).toBe(overlay);
    expect(event.event_type?.name).toBe("Action");
    expect(event.title).toBe("Rally");
  });

  it("leaves an event without a calendar or type when neither is listed", () => {
    const [event] = attachCalendars(
      [row({ overlay_calendar_id: "gone", event_type_id: null })],
      [overlay],
      []
    );
    expect(event.overlay_calendar).toBeUndefined();
    expect(event.event_type).toBeUndefined();
  });

  it("keeps the order it was given", () => {
    const events = attachCalendars([row({ id: "a" }), row({ id: "b" }), row({ id: "c" })], [overlay], []);
    expect(events.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });
});

describe("createCalendarAttacher", () => {
  it("returns the same event object for a row it has seen before", () => {
    const attach = createCalendarAttacher([overlay], []);
    const first = row({ id: "a" });
    const [once] = attach([first]);
    const [again, added] = attach([first, row({ id: "b" })]);
    expect(again).toBe(once);
    expect(added.id).toBe("b");
  });
});

describe("CALENDAR_LIST_COLUMNS", () => {
  it("asks for every field a list row carries and nothing heavy", () => {
    const columns = CALENDAR_LIST_COLUMNS.split(",");
    expect(columns.sort()).toEqual(Object.keys(row()).sort());
    expect(columns).not.toContain("description");
  });
});

describe("mergeCalendarRows", () => {
  it("keeps the first copy of an event that is in both lists", () => {
    const fresh = row({ id: "a", title: "New title", starts_at: "2027-02-01T15:00:00Z" });
    const stale = row({ id: "a", title: "Old title", starts_at: "2027-02-01T15:00:00Z" });
    const merged = mergeCalendarRows([fresh], [stale]);
    expect(merged).toHaveLength(1);
    expect(merged[0].title).toBe("New title");
  });

  it("returns the events in start order", () => {
    const merged = mergeCalendarRows(
      [row({ id: "late", starts_at: "2027-03-01T15:00:00Z" })],
      [
        row({ id: "past", starts_at: "2026-12-01T15:00:00Z" }),
        row({ id: "soon", starts_at: "2027-01-05T15:00:00Z" }),
      ]
    );
    expect(merged.map((e) => e.id)).toEqual(["past", "soon", "late"]);
  });

  it("copes with empty lists", () => {
    expect(mergeCalendarRows([], [])).toEqual([]);
    expect(mergeCalendarRows()).toEqual([]);
  });
});

describe("calendarWindow", () => {
  it("runs from 60 days back to one year ahead", () => {
    const { start, end } = calendarWindow(new Date("2027-03-16T12:00:00Z"));
    expect(start.toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(end.toISOString().slice(0, 10)).toBe("2028-03-16");
  });
});
