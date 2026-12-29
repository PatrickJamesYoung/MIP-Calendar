import { describe, expect, it } from "vitest";
import {
  eventBreadcrumbJsonLd,
  eventJsonLd,
  eventMetaDescription,
  eventPageTitle,
  hasConcreteLocation,
  isIndexableEvent,
  placeFromLocation,
  plainText,
  truncate,
  type SeoEvent,
} from "./event";
import { caseName, docketNumber, formatDayRanges, monthlySchedule } from "./schedules";
import { jsonLdScript } from "./site";

const overlay = (slug: string, name = slug) => ({
  id: slug,
  name,
  slug,
  color: "#39375b",
  default_visible: true,
  sort_order: 1,
  description: null,
});

function event(overrides: Partial<SeoEvent> = {}): SeoEvent {
  return {
    title: "Rally for Statehood",
    slug: "rally-for-statehood",
    description: "<p>Join us &amp; bring a friend.</p><br>Signs provided.",
    starts_at: "2027-01-16T00:30:00+00:00",
    ends_at: "2027-01-16T02:30:00+00:00",
    all_day: false,
    timezone: "America/New_York",
    location_type: "in_person",
    location_text: "Freedom Plaza, 1455 Pennsylvania Ave NW, Washington, DC 20004",
    image_url: null,
    cost: "Free",
    host_org: "DC Vote",
    web_link: "https://example.org/rally",
    overlay_calendar: overlay("movement", "Movement Calendar"),
    ...overrides,
  };
}

describe("event page metadata", () => {
  it("puts the local date in the title so repeated titles stay unique", () => {
    expect(eventPageTitle(event())).toBe(
      "Rally for Statehood — Fri, Jan 15, 2027 | MIP Movement Calendar"
    );
  });

  it("leads the description with when, where, and who", () => {
    expect(eventMetaDescription(event())).toBe(
      "Fri, Jan 15, 2027 at 7:30 PM · Freedom Plaza, 1455 Pennsylvania Ave NW, Washington, DC 20004. Hosted by DC Vote. Join us & bring a friend. Signs provided."
    );
  });

  it("omits the time for all-day events and survives missing fields", () => {
    const e = event({ all_day: true, location_text: null, host_org: null, description: null });
    expect(eventMetaDescription(e)).toBe("Fri, Jan 15, 2027.");
  });

  it("truncates long descriptions on a word boundary", () => {
    const e = event({ description: "word ".repeat(200) });
    const d = eventMetaDescription(e);
    expect(d.length).toBeLessThanOrEqual(200);
    expect(d.endsWith("…")).toBe(true);
    expect(truncate("short", 200)).toBe("short");
  });

  it("strips markup and decodes entities", () => {
    expect(plainText("<p>A &amp; B</p><ul><li>one</li><li>two &#8217;s</li></ul>")).toBe(
      "A & B one two ’s"
    );
  });
});

describe("indexing rules", () => {
  it("keeps session-day markers out of search results", () => {
    expect(
      isIndexableEvent({ title: "House in Session", overlay_calendar: overlay("congressional") })
    ).toBe(false);
  });

  it("indexes Supreme Court arguments only once a case is named", () => {
    const scotus = overlay("scotus");
    expect(
      isIndexableEvent({
        title: "SCOTUS Oral Argument: Apple Inc. v. Epic Games, Inc.",
        overlay_calendar: scotus,
      })
    ).toBe(true);
    expect(
      isIndexableEvent({ title: "SCOTUS Oral Argument Session", overlay_calendar: scotus })
    ).toBe(false);
    expect(
      isIndexableEvent({ title: "SCOTUS Justices' Conference", overlay_calendar: [scotus] })
    ).toBe(false);
  });

  it("indexes ordinary events, including ones with no overlay", () => {
    expect(isIndexableEvent(event())).toBe(true);
    expect(isIndexableEvent(event({ overlay_calendar: null }))).toBe(true);
  });
});

describe("Event structured data", () => {
  it("describes an in-person event with an offset start time", () => {
    const data = eventJsonLd(event())!;
    expect(data["@type"]).toBe("Event");
    expect(data.startDate).toBe("2027-01-15T19:30:00-05:00");
    expect(data.endDate).toBe("2027-01-15T21:30:00-05:00");
    expect(data.eventAttendanceMode).toBe("https://schema.org/OfflineEventAttendanceMode");
    expect(data.eventStatus).toBe("https://schema.org/EventScheduled");
    expect(data.url).toBe("https://app.movementinfrastructureproject.org/e/rally-for-statehood");
    expect(data.location).toEqual({
      "@type": "Place",
      name: "Freedom Plaza",
      address: {
        "@type": "PostalAddress",
        streetAddress: "1455 Pennsylvania Ave NW, Washington, DC 20004",
        addressLocality: "Washington",
        addressRegion: "DC",
        postalCode: "20004",
        addressCountry: "US",
      },
    });
    expect(data.organizer).toEqual({ "@type": "Organization", name: "DC Vote" });
    expect(data.isAccessibleForFree).toBe(true);
    expect(data.description).toBe("Join us & bring a friend. Signs provided.");
    expect(data.image).toEqual([
      "https://app.movementinfrastructureproject.org/e/rally-for-statehood/og.png",
    ]);
  });

  it("uses daylight time offsets in summer", () => {
    const data = eventJsonLd(event({ starts_at: "2027-07-10T22:00:00Z", ends_at: null }))!;
    expect(data.startDate).toBe("2027-07-10T18:00:00-04:00");
    expect(data.endDate).toBeUndefined();
  });

  it("gives all-day events a date with no midnight time", () => {
    const oneDay = eventJsonLd(
      event({ all_day: true, starts_at: "2027-03-06T05:00:00Z", ends_at: "2027-03-07T05:00:00Z" })
    )!;
    expect(oneDay.startDate).toBe("2027-03-06");
    expect(oneDay.endDate).toBeUndefined();
    const threeDays = eventJsonLd(
      event({ all_day: true, starts_at: "2027-03-06T05:00:00Z", ends_at: "2027-03-09T05:00:00Z" })
    )!;
    expect(threeDays.endDate).toBe("2027-03-08");
  });

  it("marks hybrid events as mixed attendance and flags cancellations", () => {
    const data = eventJsonLd(event({ location_type: "hybrid", title: "CANCELLED: Rally" }))!;
    expect(data.eventAttendanceMode).toBe("https://schema.org/MixedEventAttendanceMode");
    expect(data.eventStatus).toBe("https://schema.org/EventCancelled");
  });

  it("is omitted for online events, markers, and vague locations", () => {
    expect(eventJsonLd(event({ location_type: "online" }))).toBeNull();
    expect(eventJsonLd(event({ location_type: null, location_text: null }))).toBeNull();
    expect(eventJsonLd(event({ location_text: "RSVP for Location · Washington, DC, DC 20009 US" }))).toBeNull();
    expect(eventJsonLd(event({ location_text: "Location to be provided" }))).toBeNull();
    expect(eventJsonLd(event({ location_text: "This event will be held in the 20020 zip code" }))).toBeNull();
    expect(hasConcreteLocation("Hybrid")).toBe(false);
    expect(hasConcreteLocation("Takoma DC Library")).toBe(true);
  });

  it("does not claim a price for paid or donation events", () => {
    const data = eventJsonLd(event({ cost: "$15-29 suggested donation" }))!;
    expect(data.isAccessibleForFree).toBeUndefined();
    expect(data.offers).toBeUndefined();
  });

  it("reads venue-only and address-only locations", () => {
    expect(placeFromLocation("Takoma DC Library")).toEqual({
      "@type": "Place",
      name: "Takoma DC Library",
      address: { "@type": "PostalAddress", addressRegion: "DC", addressCountry: "US" },
    });
    const addr = placeFromLocation("610 Water St SW Washington, District Of Columbia 20024");
    expect(addr.name).toBeUndefined();
    expect(addr.address.postalCode).toBe("20024");
    expect(addr.address.addressRegion).toBe("DC");
  });

  it("does not mistake DC street names for states", () => {
    expect(placeFromLocation("2100 Virginia Ave NW").address.addressRegion).toBeUndefined();
    expect(placeFromLocation("Busboys and Poets, 5331 Baltimore Ave, Hyattsville, MD 20781").address.addressRegion).toBe("MD");
    expect(placeFromLocation("1000 Wilson Blvd, Arlington, Virginia").address.addressRegion).toBe("VA");
  });

  it("builds a breadcrumb through the overlay landing page", () => {
    const crumbs = eventBreadcrumbJsonLd(
      event({ slug: "scotus-x", title: "SCOTUS Oral Argument: A v. B", overlay_calendar: overlay("scotus") })
    ) as { itemListElement: { name: string; item: string }[] };
    expect(crumbs.itemListElement.map((c) => c.item)).toEqual([
      "https://app.movementinfrastructureproject.org/calendar",
      "https://app.movementinfrastructureproject.org/supreme-court",
      "https://app.movementinfrastructureproject.org/e/scotus-x",
    ]);
  });

  it("cannot be broken out of its script tag by event text", () => {
    const html = jsonLdScript({ name: "</script><script>alert(1)</script>" });
    expect(html).not.toContain("</script>");
    expect(JSON.parse(html).name).toBe("</script><script>alert(1)</script>");
  });
});

describe("schedule helpers", () => {
  it("collapses consecutive days into ranges", () => {
    expect(
      formatDayRanges(["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-11", "2027-01-05"])
    ).toBe("4–6, 11");
    expect(formatDayRanges(["2027-02-27", "2027-02-28"])).toBe("27–28");
  });

  it("builds one row per month across chambers", () => {
    const rows = monthlySchedule({
      house: ["2027-01-04", "2027-01-05", "2027-03-01"],
      senate: ["2027-01-05", "2027-02-01"],
    });
    expect(rows.map((r) => r.label)).toEqual(["January 2027", "February 2027", "March 2027"]);
    expect(rows[0].columns).toEqual({ house: "4–5", senate: "5" });
    expect(rows[1].columns.house).toBeUndefined();
  });

  it("keeps recess months as empty rows", () => {
    const rows = monthlySchedule({
      house: ["2027-07-29", "2027-09-07"],
      senate: ["2027-07-30", "2027-09-13", "2028-01-04"],
    });
    expect(rows.map((r) => r.monthKey)).toEqual([
      "2027-07",
      "2027-08",
      "2027-09",
      "2027-10",
      "2027-11",
      "2027-12",
      "2028-01",
    ]);
    expect(rows[1].columns).toEqual({});
  });

  it("reads docket numbers and case names", () => {
    expect(
      docketNumber("https://www.supremecourt.gov/docket/docketfiles/html/public/25-1311.html")
    ).toBe("25-1311");
    expect(docketNumber("https://www.scotusblog.com/calendar/")).toBeNull();
    expect(caseName("SCOTUS Oral Argument: Berry v. United States")).toBe("Berry v. United States");
    expect(caseName("SCOTUS Oral Argument Session")).toBeNull();
  });
});
