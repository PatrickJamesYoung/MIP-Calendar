import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildComposition,
  buildSubject,
  FRIDAY_CONGRESS_NOTE,
  type SourceRecord,
} from "@/lib/daybook/build";
import { renderEmailHtml } from "@/lib/daybook/render";
import { validateDraft } from "@/lib/daybook/validation";
import { SOURCE_KEYS, type SourceKey } from "@/lib/daybook/types";

/**
 * What the Python fetchers actually emit, generated from the saved real
 * source responses (see ingest/daybook/contract_sample.py). Using it here
 * means a field the two sides disagree about fails a test instead of
 * silently dropping a section from the email.
 */
const SAMPLE = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "fixtures/daybook-source-payloads.json"), "utf8"),
) as Record<SourceKey, { items: Record<string, unknown>[] }>;

function sources(overrides: Partial<Record<SourceKey, SourceRecord>> = {}) {
  const out: Partial<Record<SourceKey, SourceRecord>> = {};
  for (const key of SOURCE_KEYS) out[key] = { ok: true, payload: SAMPLE[key] };
  return { ...out, ...overrides };
}

const MONDAY = "2026-12-28";
const FRIDAY = "2027-01-08";

function validate(built: ReturnType<typeof buildComposition>, mipSourceCount: number) {
  return validateDraft({
    composition: built.composition,
    html: renderEmailHtml(built.composition),
    subject: built.composition.subject,
    archiveUrlResolves: true,
    movementCalendarSourceCount: mipSourceCount,
    sections: built.sections,
  });
}

describe("contract with the Python fetchers", () => {
  it("has a sample for every source key", () => {
    expect(Object.keys(SAMPLE).sort()).toEqual([...SOURCE_KEYS].sort());
  });

  it("carries every item from every source into the briefing", () => {
    const { composition, sections } = buildComposition({
      publication_date: MONDAY,
      edition: "daybook",
      sources: sources(),
    });
    for (const s of sections) {
      expect(s.status, `${s.section}: ${s.detail ?? ""}`).toBe("included");
      expect(s.composed).toBe(SAMPLE[s.source_key].items.length);
      expect(composition[s.section]).toHaveLength(SAMPLE[s.source_key].items.length);
    }
  });

  it("keeps items in the order the source gave them", () => {
    const { composition } = buildComposition({ publication_date: MONDAY, edition: "daybook", sources: sources() });
    expect(composition.movement_calendar.map((i) => i.title)).toEqual(
      SAMPLE.mip_calendar.items.map((i) => i.title),
    );
    expect(composition.dc_council.map((i) => i.title)).toEqual(SAMPLE.dc_council.items.map((i) => i.title));
    expect(composition.alert_dc.map((i) => i.headline)).toEqual(SAMPLE.alert_dc.items.map((i) => i.headline));
  });

  it("produces a draft that passes every pre-send check", () => {
    const built = buildComposition({ publication_date: MONDAY, edition: "daybook", sources: sources() });
    const report = validate(built, SAMPLE.mip_calendar.items.length);
    expect(report.checks.filter((c) => !c.ok)).toEqual([]);
    expect(report.passed).toBe(true);
  });
});

describe("subject line", () => {
  it("names the weekday and date for the daily edition", () => {
    expect(buildSubject("2026-12-28", "daybook")).toBe("DC Daybook — Monday, December 28, 2026");
    expect(buildSubject("2027-01-08", "daybook")).toBe("DC Daybook — Friday, January 8, 2027");
  });
  it("names the week for the weekly edition", () => {
    expect(buildSubject("2027-01-03", "weekly")).toBe("DC Weekly Planner — Week of January 3, 2027");
  });
});

describe("failed or unreadable sources", () => {
  it("omits the section for a source that failed", () => {
    const built = buildComposition({
      publication_date: MONDAY,
      edition: "daybook",
      sources: sources({ scotus: { ok: false, payload: null } }),
    });
    expect(built.composition.scotus).toEqual([]);
    expect(built.sections.find((s) => s.section === "scotus")?.status).toBe("source_failed");
    const html = renderEmailHtml(built.composition);
    expect(html).not.toContain("Supreme Court");
    expect(html).toContain("DC Council");
    // A failed optional section does not hold up the rest of the email.
    const report = validate(built, SAMPLE.mip_calendar.items.length);
    expect(report.passed).toBe(true);
    expect(report.checks.find((c) => c.name === "sections_omitted_for_errors")?.detail).toContain("scotus");
  });

  it("omits the section for a source that never reported", () => {
    const s = sources();
    delete s.mayor;
    const built = buildComposition({ publication_date: MONDAY, edition: "daybook", sources: s });
    expect(built.sections.find((x) => x.section === "mayor")?.status).toBe("source_failed");
    expect(renderEmailHtml(built.composition)).not.toContain("Mayor");
  });

  it("omits the whole section, not just the bad item, when one item is malformed", () => {
    const items = [...SAMPLE.dc_council.items, { title: "", start: "2026-12-01T10:00:00-05:00" }];
    const built = buildComposition({
      publication_date: MONDAY,
      edition: "daybook",
      sources: sources({ dc_council: { ok: true, payload: { items } } }),
    });
    const count = built.sections.find((s) => s.section === "dc_council");
    expect(count?.status).toBe("bad_items");
    expect(count?.source).toBe(items.length);
    expect(count?.composed).toBe(0);
    expect(built.composition.dc_council).toEqual([]);
  });

  it("omits a section whose item has an empty or unreadable time", () => {
    // Seen in a stored September 2026 run: a committee meeting with start "".
    const items = [
      ...SAMPLE.congress.items,
      { chamber: "house", committee: "Committee", title: "Committee meeting", start: "" },
    ];
    const built = buildComposition({
      publication_date: MONDAY,
      edition: "daybook",
      sources: sources({ congress: { ok: true, payload: { items } } }),
    });
    const count = built.sections.find((s) => s.section === "congress");
    expect(count?.status).toBe("bad_items");
    expect(count?.detail).toContain("start");
  });

  it("treats a payload without an items array as unreadable", () => {
    const built = buildComposition({
      publication_date: MONDAY,
      edition: "daybook",
      sources: sources({ alert_dc: { ok: true, payload: { note: "todo" } } }),
    });
    expect(built.sections.find((s) => s.section === "alert_dc")?.status).toBe("bad_payload");
  });

  it("blocks the send when a movement calendar event is malformed", () => {
    const items = [...SAMPLE.mip_calendar.items, { title: "No start time" }];
    const built = buildComposition({
      publication_date: MONDAY,
      edition: "daybook",
      sources: sources({ mip_calendar: { ok: true, payload: { items } } }),
    });
    const report = validate(built, items.length);
    expect(report.passed).toBe(false);
    expect(report.checks.find((c) => c.name === "movement_calendar_count_matches_source")?.ok).toBe(false);
  });

  it("blocks the send when there is nothing at all to publish", () => {
    const empty: Partial<Record<SourceKey, SourceRecord>> = {};
    for (const key of SOURCE_KEYS) empty[key] = { ok: true, payload: { items: [] } };
    const built = buildComposition({ publication_date: MONDAY, edition: "daybook", sources: empty });
    expect(built.sections.every((s) => s.status === "empty")).toBe(true);
    const report = validate(built, 0);
    expect(report.checks.find((c) => c.name === "has_content")?.ok).toBe(false);
    expect(report.passed).toBe(false);
  });
});

describe("Friday rule", () => {
  it("skips both congressional sections and shows the note on a Friday daybook", () => {
    const built = buildComposition({ publication_date: FRIDAY, edition: "daybook", sources: sources() });
    expect(built.composition.congress).toEqual([]);
    expect(built.composition.press_gallery).toEqual([]);
    expect(built.composition.congress_note).toBe(FRIDAY_CONGRESS_NOTE);
    expect(built.sections.filter((s) => s.status === "friday_rule").map((s) => s.section).sort()).toEqual([
      "congress",
      "press_gallery",
    ]);
    const html = renderEmailHtml(built.composition);
    expect(html).toContain("Congress is typically out of session on Fridays");
    expect(html).not.toContain("Congressional Committee Schedule");
    expect(html).not.toContain("Congressional Press Pool");
    expect(validate(built, SAMPLE.mip_calendar.items.length).passed).toBe(true);
  });

  it("does not apply Monday through Thursday", () => {
    const built = buildComposition({ publication_date: "2027-01-07", edition: "daybook", sources: sources() });
    expect(built.composition.congress_note).toBeNull();
    expect(built.composition.congress.length).toBeGreaterThan(0);
  });

  it("does not apply to the weekly planner", () => {
    // A weekly edition is never dated on a Friday in practice, but the rule
    // is about the daily edition and must not leak.
    const built = buildComposition({ publication_date: FRIDAY, edition: "weekly", sources: sources() });
    expect(built.composition.congress_note).toBeNull();
    expect(built.composition.congress.length).toBeGreaterThan(0);
  });
});

describe("weather", () => {
  const forecast = SAMPLE.weather.items[0];
  const build = (edition: "daybook" | "weekly", date = MONDAY, over = {}) =>
    buildComposition({ publication_date: date, edition, sources: sources(over) });

  it("leads the daily email with the forecast, conditions, alerts, and outlook", () => {
    const html = renderEmailHtml(build("daybook").composition);
    expect(html.indexOf(">Weather</h2>")).toBeLessThan(html.indexOf(">Movement Calendar</h2>"));
    expect(html).toContain("<strong>Light Rain.</strong> Rain. Cloudy, with a high near 46.");
    expect(html).toContain("<strong>46° / 37°</strong>");
    expect(html).toContain(">High / Low</div>");
    expect(html).toMatch(/<strong>NW [^<]+<\/strong><div[^>]*>Wind<\/div>/);
    expect(html).toMatch(/<strong>7:26 AM<\/strong><div[^>]*>Sunrise<\/div>/);
    expect(html).toMatch(/<strong>4:53 PM<\/strong><div[^>]*>Sunset<\/div>/);
    expect(html).not.toContain("87%");
    expect(html).toContain("<strong>Flood Watch</strong> until 7:00 PM");
    expect(html).toContain("<strong>Wind Advisory</strong> until 6:00 PM");
    expect(html).toContain(">Tonight</div>");
    expect(html).toContain(">Tuesday</div>");
    expect(html).toContain("47° / 34°");
    expect(html).toContain("National Weather Service</a>");
  });

  it("is left out of the weekly planner", () => {
    const built = build("weekly");
    expect(built.composition.weather).toEqual([]);
    expect(built.sections.find((s) => s.section === "weather")).toMatchObject({
      status: "empty", composed: 0, detail: "daily edition only",
    });
    expect(renderEmailHtml(built.composition)).not.toContain(">Weather</h2>");
  });

  it("is left out when the forecast is for a different day", () => {
    const built = build("daybook", "2026-12-29");
    expect(built.composition.weather).toEqual([]);
    const row = built.sections.find((s) => s.section === "weather");
    expect(row?.status).toBe("bad_items");
    expect(row?.detail).toContain("2026-12-28, not 2026-12-29");
    expect(renderEmailHtml(built.composition)).not.toContain(">Weather</h2>");
  });

  it("is left out, without blocking the send, when the forecast could not be fetched", () => {
    const built = build("daybook", MONDAY, { weather: { ok: false, payload: null } });
    expect(built.composition.weather).toEqual([]);
    const report = validate(built, SAMPLE.mip_calendar.items.length);
    expect(report.passed).toBe(true);
    expect(report.checks.find((c) => c.name === "sections_omitted_for_errors")?.detail).toContain("weather");
  });

  it("does not count as content on its own", () => {
    const only: Partial<Record<SourceKey, SourceRecord>> = {};
    for (const key of SOURCE_KEYS) only[key] = { ok: true, payload: { items: [] } };
    only.weather = { ok: true, payload: SAMPLE.weather };
    const built = buildComposition({ publication_date: MONDAY, edition: "daybook", sources: only });
    expect(built.composition.weather).toHaveLength(1);
    expect(validate(built, 0).checks.find((c) => c.name === "has_content")?.ok).toBe(false);
  });

  it("omits the forecast when a required field is missing", () => {
    const rest: Record<string, unknown> = { ...forecast };
    delete rest.headline;
    const built = build("daybook", MONDAY, { weather: { ok: true, payload: { items: [rest] } } });
    expect(built.sections.find((s) => s.section === "weather")?.status).toBe("bad_items");
    expect(built.composition.weather).toEqual([]);
  });

  it("shows only what is known when the forecast starts at night", () => {
    const night = { ...forecast, period: "Tonight", headline: "Mostly Clear", high_f: null, alerts: [], outlook: [] };
    const html = renderEmailHtml(
      build("daybook", MONDAY, { weather: { ok: true, payload: { items: [night] } } }).composition,
    );
    expect(html).toContain("<strong>Mostly Clear.</strong>");
    expect(html).toMatch(/<strong>37°<\/strong><div[^>]*>Low<\/div>/);
    expect(html).not.toContain("46°");
    expect(html).not.toContain(">High");
    // No outlook cards when the forecast has no outlook.
    expect(html).not.toContain(">Tuesday</div>");
  });
});

describe("rendered email", () => {
  const built = buildComposition({ publication_date: MONDAY, edition: "daybook", sources: sources() });
  const html = renderEmailHtml(built.composition);

  it("puts the sections in the agreed order with the agreed names", () => {
    const order = [
      "Weather",
      "Movement Calendar",
      "AlertDC",
      "Congressional Press Pool",
      "Congressional Committee Schedule",
      "Supreme Court",
      "Trump&#39;s Schedule",
      "Mayor&#39;s Office",
      "DC Council",
    ];
    const positions = order.map((name) => html.indexOf(`>${name}</h2>`));
    expect(positions.every((p) => p >= 0), JSON.stringify(positions)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("includes the two requested subheadings and their links", () => {
    expect(html).toContain("From the Movement Infrastructure Project&#39;s Movement Calendar.".replace(/&#39;/g, "'"));
    expect(html).toContain('href="https://calendar.movementinfrastructureproject.org"');
    expect(html).toContain("White House Press Pool Report</a>");
    expect(html).toContain('href="https://www.forth.news/whpool/Cbva3YjK27VrM6642eary"');
  });

  it("escapes text that came from a source", () => {
    expect(html).toContain("Rally &amp; March: &quot;Housing Now&quot; &lt;bring signs&gt;");
    expect(html).not.toContain("<bring signs>");
  });

  it("shows decoded text, not raw HTML entities from the calendar feed", () => {
    expect(html).toContain("Petworth Library + Online");
    expect(html).not.toContain("&amp;#");
  });

  it("does not print an organizer's email address", () => {
    expect(SAMPLE.mip_calendar.items.some((i) => String(i.organizer ?? "").includes("@"))).toBe(true);
    expect(html).not.toContain("info@example.org");
  });

  it("shows every item's title or description", () => {
    const esc = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    for (const key of SOURCE_KEYS) {
      for (const item of SAMPLE[key].items) {
        const label = (item.title ?? item.headline ?? item.description) as string;
        // Long committee titles are shortened for display, so check the opening.
        expect(html, `${key}: ${label}`).toContain(esc(label.slice(0, 120)));
      }
    }
  });

  it("shortens a very long committee title and links to the full listing", () => {
    const long = SAMPLE.congress.items.find((i) => String(i.title).length > 500);
    expect(long, "the sample should include a long real title").toBeTruthy();
    const title = String(long!.title);
    expect(html).not.toContain(title);
    expect(html).toMatch(/Business meeting to consider the nominations of Nicole Saphier[^<]{100,230}…<\/a>/);
    expect(html).toContain(`href="${long!.url}"`);
    // Shortening text is not dropping an item.
    expect(built.composition.congress).toHaveLength(SAMPLE.congress.items.length);
    expect(built.composition.congress[0].title).toBe(title);
  });

  it("does not repeat the chamber in front of a committee name that already has it", () => {
    expect(html).toContain(">Senate Judiciary · Hart Senate Office Building 216<");
    expect(html).toContain(">House Ways and Means<");
    expect(html).not.toContain("Senate Senate");
    expect(html).not.toContain("House House");
  });

  it("builds the Supreme Court line from the calendar's own fields", () => {
    const first = built.composition.scotus[0];
    expect(first.summary).toMatch(/^Oral argument at 10 a\.m\. · No\. \d{2}-\d+/);
    const second = built.composition.scotus.find((i, idx) => idx > 0 && /second case/.test(i.summary));
    expect(second, "expected a second argument on some day in the sample").toBeTruthy();
  });

  it("groups every line of the weekly edition under its day", () => {
    const weekly = buildComposition({ publication_date: "2026-11-29", edition: "weekly", sources: sources() });
    const out = renderEmailHtml(weekly.composition);
    /** The time column of the first row under a day band, within one section. */
    const firstTimeUnder = (sectionName: string, day: string) => {
      const start = out.indexOf(`>${sectionName}</h2>`);
      const card = out.slice(start, out.indexOf("<h2", start + 1) === -1 ? undefined : out.indexOf("<h2", start + 1));
      const band = card.indexOf(`>${day}</td></tr>`);
      if (band === -1) return null;
      const m = /^<tr><td width="110"[^>]*>([^<]*)/.exec(card.slice(band + day.length + 11));
      return m ? m[1] : "";
    };
    expect(firstTimeUnder("Supreme Court", "Monday, November 30")).toBe(""); // date only, no time column
    expect(firstTimeUnder("DC Council", "Tuesday, December 1")).toBe("9:00 AM");
    expect(firstTimeUnder("Mayor&#39;s Office", "Thursday, December 10")).toBe("11:00 AM");
    expect(firstTimeUnder("Trump&#39;s Schedule", "Monday, December 28")).toBe("11:00 AM ET");
    expect(firstTimeUnder("Congressional Press Pool", "Thursday, December 31")).toBe("3:00 PM");
  });

  it("does not put an undated weekly item under another day's band", () => {
    const weekly = buildComposition({ publication_date: "2026-11-29", edition: "weekly", sources: sources() });
    const comp = { ...weekly.composition, mayor: [...weekly.composition.mayor, { title: "Undated appearance", start: null, time: null }] };
    const out = renderEmailHtml(comp as typeof weekly.composition);
    expect(out.indexOf(">Date not listed</td>")).toBeGreaterThan(-1);
    expect(out.indexOf(">Date not listed</td>")).toBeLessThan(out.indexOf("Undated appearance"));
  });

  it("uses the card layout with the brand colors and no header block", () => {
    // MIP style guide, December 2026: Pale Tint page, Chartreuse rule, Ink footer.
    expect(html).toContain('bgcolor="#F7F5FC"');
    expect(html).toContain("border-bottom:3px solid #C2E812");
    expect(html).toContain('bgcolor="#1B1236"');
    expect(html).toContain(">DC Daybook</div>");
    // Buttondown supplies the header, so the first thing in the body is a section card.
    expect(html.indexOf("<h2")).toBeLessThan(html.indexOf("DC Daybook</div>"));
    expect(html).not.toContain("<h1");
    // Email clients drop CSS backgrounds on block elements; colors live on table cells.
    expect(html).not.toMatch(/<(?:div|p|section)[^>]*background/);
    for (const cell of html.match(/<td[^>]*background-color:[^>]*>/g) ?? []) {
      expect(cell).toContain("bgcolor=");
    }
  });

  it("follows the MIP style guide: Work Sans, Title Case, palette colors only", () => {
    const withNote = renderEmailHtml({
      ...built.composition,
      note: { headline: "A Note", body: "Text", button_label: "Read More", button_url: "https://example.org" },
    });
    // Royal Violet, Chartreuse, Ink, White, Pale Tint, Lavender and Pink from the
    // guide, plus the website's muted text, rule and on-dark text.
    const palette = new Set([
      "#3d2877", "#c2e812", "#1b1236", "#ffffff", "#f7f5fc", "#a595d0", "#e60086", "#5b546e", "#e0dbee", "#d9d3ea",
    ]);
    for (const out of [html, withNote]) {
      expect(out).toContain("family=Work+Sans:wght@400;600;700;800");
      expect(out).toContain("font-family:'Work Sans',Arial,Helvetica,sans-serif");
      expect(out).not.toContain("Montserrat");
      // Headings and labels are Title Case, not tracked capitals.
      expect(out).not.toMatch(/text-transform|letter-spacing/);
      const colors = out.match(/(?:color:|solid |bgcolor=")#[0-9a-fA-F]{3,8}/g) ?? [];
      expect(colors.length).toBeGreaterThan(20);
      for (const c of colors) expect(palette, c).toContain(c.slice(c.indexOf("#")).toLowerCase());
      // Text on Chartreuse is Royal Violet or Ink, never white.
      expect(out).not.toMatch(/background-color:#C2E812;color:#ffffff/i);
    }
    // Headings are Royal Violet ExtraBold; the note's button is a Royal Violet pill with a white label.
    expect(html).toMatch(/<h2 style="margin:0;font-family:'Work Sans',[^"]*font-weight:800;[^"]*color:#3D2877">Weather<\/h2>/);
    expect(withNote).toMatch(/bgcolor="#3D2877" style="background-color:#3D2877;border-radius:999px">/);
  });

  it("marks each committee meeting with its chamber", () => {
    expect(html).toMatch(/background-color:#3D2877;color:#ffffff;[^>]*>Senate<\/span>/);
    // Text on Chartreuse is Royal Violet, never white.
    expect(html).toMatch(/background-color:#C2E812;color:#3D2877;[^>]*>House<\/span>/);
  });

  it("catches a card heading with nothing under it", () => {
    const check = (h: string) =>
      validateDraft({
        composition: built.composition,
        html: h,
        subject: built.composition.subject,
        archiveUrlResolves: true,
        movementCalendarSourceCount: SAMPLE.mip_calendar.items.length,
        sections: built.sections,
      }).checks.find((c) => c.name === "no_empty_section_headers")?.ok;
    expect(check(html)).toBe(true);
    // Strip the DC Council card down to its heading and spacer rows.
    const hollow = html.replace(
      /(>DC Council<\/h2><\/td><\/tr>)[\s\S]*?(<tr><td bgcolor="#ffffff" style="background-color:#ffffff;height:8px)/,
      "$1$2",
    );
    expect(hollow).not.toBe(html);
    expect(check(hollow)).toBe(false);
  });

  it("leaves no heading without content", () => {
    for (const edition of ["daybook", "weekly"] as const) {
      const empty: Partial<Record<SourceKey, SourceRecord>> = {};
      for (const key of SOURCE_KEYS) empty[key] = { ok: true, payload: { items: [] } };
      empty.mip_calendar = { ok: true, payload: SAMPLE.mip_calendar };
      const out = renderEmailHtml(buildComposition({ publication_date: MONDAY, edition, sources: empty }).composition);
      expect(out.match(/<h2/g)).toHaveLength(1);
    }
  });
});

describe("Movement Calendar in the daily edition", () => {
  // A day band: a Pale Tint cell with the band's own padding (the weather
  // cards use the same tint, with different padding).
  const BAND = 'bgcolor="#F7F5FC" style="background-color:#F7F5FC;padding:6px 10px;';
  const ev = (title: string, start: string) => ({ title, start });
  const render = (items: Record<string, unknown>[], date = MONDAY, edition: "daybook" | "weekly" = "daybook") => {
    // Only the Movement Calendar has items, so every band in the output is its own.
    const only: Partial<Record<SourceKey, SourceRecord>> = {};
    for (const key of SOURCE_KEYS) only[key] = { ok: true, payload: { items: [] } };
    only.mip_calendar = { ok: true, payload: { items } };
    const built = buildComposition({ publication_date: date, edition, sources: only });
    return { built, html: renderEmailHtml(built.composition), items };
  };
  const bands = (html: string) =>
    [...html.matchAll(/<td[^>]*bgcolor="#F7F5FC" style="background-color:#F7F5FC;padding:6px 10px;[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);

  it("puts today's and tomorrow's events under their own headings", () => {
    const { built, html, items } = render([
      ev("Morning picket", "2026-12-28T09:00:00-05:00"),
      ev("Evening vigil", "2026-12-28T18:00:00-05:00"),
      ev("Tenant meeting", "2026-12-29T19:00:00-05:00"),
    ]);
    expect(bands(html)).toEqual(["Today · Monday, December 28", "Tomorrow · Tuesday, December 29"]);
    const at = (s: string) => html.indexOf(s);
    expect(at("Today · Monday")).toBeLessThan(at("Morning picket"));
    expect(at("Morning picket")).toBeLessThan(at("Evening vigil"));
    expect(at("Evening vigil")).toBeLessThan(at("Tomorrow · Tuesday"));
    expect(at("Tomorrow · Tuesday")).toBeLessThan(at("Tenant meeting"));
    expect(validate(built, items.length).passed).toBe(true);
  });

  it("shows only the Tomorrow heading when nothing is listed today", () => {
    const { built, html, items } = render([ev("Tenant meeting", "2026-12-29T19:00:00-05:00")]);
    expect(bands(html)).toEqual(["Tomorrow · Tuesday, December 29"]);
    expect(validate(built, items.length).passed).toBe(true);
  });

  it("shows only the Today heading when nothing is listed tomorrow", () => {
    const { html } = render([ev("Morning picket", "2026-12-28T09:00:00-05:00")]);
    expect(bands(html)).toEqual(["Today · Monday, December 28"]);
  });

  it("keeps Today first even if the source lists tomorrow's event first", () => {
    const { html } = render([
      ev("Tenant meeting", "2026-12-29T19:00:00-05:00"),
      ev("Morning picket", "2026-12-28T09:00:00-05:00"),
    ]);
    expect(bands(html)).toEqual(["Today · Monday, December 28", "Tomorrow · Tuesday, December 29"]);
    expect(html.indexOf("Morning picket")).toBeLessThan(html.indexOf("Tenant meeting"));
  });

  it("works out tomorrow across a month and year end", () => {
    const { html } = render(
      [ev("Watch night", "2026-12-31T22:00:00-05:00"), ev("New Year march", "2027-01-01T12:00:00-05:00")],
      "2026-12-31",
    );
    expect(bands(html)).toEqual(["Today · Thursday, December 31", "Tomorrow · Friday, January 1"]);
  });

  it("files a late-evening event under the Eastern day it starts on", () => {
    // 11:30 PM ET on the 28th is already the 29th in UTC.
    const { html } = render([ev("Late vigil", "2026-12-29T04:30:00Z")]);
    expect(bands(html)).toEqual(["Today · Monday, December 28"]);
  });

  it("labels an event outside the two days by its date instead of guessing", () => {
    const { html } = render([
      ev("Morning picket", "2026-12-28T09:00:00-05:00"),
      ev("Stray", "2026-12-30T09:00:00-05:00"),
    ]);
    expect(bands(html)).toEqual(["Today · Monday, December 28", "Wednesday, December 30"]);
  });

  it("leaves the other daily sections as flat lists", () => {
    const built = buildComposition({ publication_date: MONDAY, edition: "daybook", sources: sources() });
    const html = renderEmailHtml(built.composition);
    // The sample calendar has two events, both today: one band in the whole email.
    expect(html.split(BAND).length - 1).toBe(1);
    expect(bands(html)).toEqual(["Today · Monday, December 28"]);
  });

  it("leaves the weekly planner on plain day headings", () => {
    const { html } = render(
      [ev("Morning picket", "2026-12-28T09:00:00-05:00"), ev("Tenant meeting", "2026-12-29T19:00:00-05:00")],
      "2026-12-27",
      "weekly",
    );
    expect(bands(html)).toEqual(["Monday, December 28", "Tuesday, December 29"]);
    expect(html).not.toContain("Today ·");
    expect(html).not.toContain("Tomorrow ·");
  });
});
