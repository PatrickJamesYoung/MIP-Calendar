import { describe, expect, it } from "vitest";
import {
  capacityRange,
  formatDollars,
  groupEventsByDay,
  homeDayKey,
  homeEventTime,
  homeEventWhen,
  parseMailchimpFormAction,
  pickNextUp,
  type HomeEvent,
} from "./home";

function event(over: Partial<HomeEvent>): HomeEvent {
  return {
    id: over.slug ?? "id",
    title: "Rally",
    slug: "rally",
    starts_at: "2026-12-30T22:00:00Z",
    all_day: false,
    location_text: null,
    ...over,
  };
}

describe("homepage dates", () => {
  it("uses Washington time, not UTC, to decide the day", () => {
    // 9:00 PM on Dec 31 in DC is already Jan 1 in UTC.
    expect(homeDayKey("2027-01-01T02:00:00Z")).toBe("2026-12-31");
    expect(homeEventTime(event({ starts_at: "2027-01-01T02:00:00Z" }))).toBe("9:00 PM");
  });

  it("follows daylight saving time", () => {
    expect(homeEventTime(event({ starts_at: "2027-07-01T22:00:00Z" }))).toBe("6:00 PM");
  });

  it("writes the Next Up line with and without a time", () => {
    expect(homeEventWhen(event({}))).toBe("Wed, Dec 30 at 5:00 PM");
    expect(homeEventWhen(event({ all_day: true, starts_at: "2026-12-30T05:00:00Z" }))).toBe(
      "Wed, Dec 30"
    );
  });
});

describe("groupEventsByDay", () => {
  it("groups by Washington day and puts all-day events first", () => {
    const days = groupEventsByDay([
      event({ slug: "a", starts_at: "2026-12-30T22:00:00Z" }),
      event({ slug: "b", starts_at: "2026-12-30T23:00:00Z" }),
      event({ slug: "c", starts_at: "2027-01-01T02:00:00Z" }),
      event({ slug: "d", starts_at: "2027-01-01T04:30:00Z", all_day: true }),
      event({ slug: "e", starts_at: "2027-01-02T16:00:00Z" }),
    ]);
    expect(days.map((d) => `${d.weekday} ${d.date}`)).toEqual([
      "Wed Dec 30",
      "Thu Dec 31",
      "Sat Jan 2",
    ]);
    expect(days[0].events.map((e) => e.slug)).toEqual(["a", "b"]);
    expect(days[1].events.map((e) => e.slug)).toEqual(["d", "c"]);
  });

  it("returns nothing for an empty week", () => {
    expect(groupEventsByDay([])).toEqual([]);
  });
});

describe("pickNextUp", () => {
  it("prefers the first event with a start time", () => {
    const next = pickNextUp([event({ slug: "all", all_day: true }), event({ slug: "timed" })]);
    expect(next?.slug).toBe("timed");
  });

  it("falls back to an all-day event, then to nothing", () => {
    expect(pickNextUp([event({ slug: "all", all_day: true })])?.slug).toBe("all");
    expect(pickNextUp([])).toBeNull();
  });
});

describe("prices and room sizes", () => {
  it("drops the cents from whole dollars only", () => {
    expect(formatDollars(10)).toBe("$10");
    expect(formatDollars(0.5)).toBe("$0.50");
  });

  it("describes the range of room sizes", () => {
    const room = (capacity: number | null) => ({
      slug: `r${capacity}`,
      name: "Room",
      capacity,
      suggested_contribution_per_hour: 15,
    });
    expect(capacityRange([room(12), room(60), room(45)])).toBe("12 to 60");
    expect(capacityRange([room(12)])).toBe("12");
    expect(capacityRange([room(null)])).toBeNull();
  });
});

describe("parseMailchimpFormAction", () => {
  const good = "https://example.us7.list-manage.com/subscribe/post?u=abc123&id=def456&f_id=00aa";

  it("accepts a Mailchimp form address and names its hidden field", () => {
    expect(parseMailchimpFormAction(good)).toEqual({
      action: good,
      honeypot: "b_abc123_def456",
    });
  });

  it("accepts the address as pasted from Mailchimp's embed code", () => {
    const pasted = good.replace(/&/g, "&amp;");
    expect(parseMailchimpFormAction(`  ${pasted} `)?.honeypot).toBe("b_abc123_def456");
  });

  it("rejects anything that is not a Mailchimp signup address", () => {
    for (const bad of [
      undefined,
      "",
      "not a url",
      "http://example.us7.list-manage.com/subscribe/post?u=abc&id=def",
      "https://list-manage.com.evil.example/subscribe/post?u=abc&id=def",
      "https://example.us7.list-manage.com/unsubscribe?u=abc&id=def",
      "https://example.us7.list-manage.com/subscribe/post?u=abc",
      "https://example.us7.list-manage.com/subscribe/post?u=a b&id=def",
    ]) {
      expect(parseMailchimpFormAction(bad)).toBeNull();
    }
  });
});
