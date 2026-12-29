/**
 * Deterministic composition for the Daybook / Weekly Planner.
 *
 * NO LLM in this path. The Python fetchers already emit typed items for
 * every source, so the briefing is assembled by copying those items into
 * the composition one for one. Nothing is summarized, reordered by
 * judgment, or selected, which means an event that was fetched cannot be
 * dropped on the way to the email.
 *
 * (The previous version handed the source payloads to a model and asked
 * it to return the composition. On 2026-10-12 and 2026-10-29 it returned
 * fewer movement-calendar events than it was given, and those drafts were
 * blocked by validation.)
 *
 * Rules applied here:
 *   - A source that failed, or whose payload is not in the expected shape,
 *     has its whole section omitted.
 *   - If any single item in a section is malformed, the whole section is
 *     omitted rather than rendered with a gap. The count report records
 *     it, and for the movement calendar (the one hard-required section)
 *     the count check in validation.ts blocks the send.
 *   - Weather is daily-edition only, and is left out if the forecast is
 *     not for the publication date.
 *   - On Fridays the daily edition skips the congressional press gallery
 *     and committee schedule and shows a one-line note instead.
 *   - A special note an admin assigned to this date is copied in as
 *     written and shown first. It does not count as briefing content.
 */

import type { z } from "zod";
import {
  AlertDcItem,
  CalendarItem,
  CommitteeHearing,
  CouncilItem,
  DaybookComposition,
  MayorItem,
  PressGalleryItem,
  ScotusItem,
  WeatherForecast,
  WhiteHouseItem,
  type DaybookEdition,
  type SpecialNote,
  type SourceKey,
} from "./types";

export type SectionKey =
  | "weather"
  | "movement_calendar"
  | "alert_dc"
  | "press_gallery"
  | "congress"
  | "scotus"
  | "white_house"
  | "mayor"
  | "dc_council";

export type SectionStatus =
  | "included"          // items copied through
  | "empty"             // source succeeded but had nothing for this date
  | "source_failed"     // fetch failed or was never reported
  | "bad_payload"       // payload missing an `items` array
  | "bad_items"         // one or more items failed schema validation
  | "friday_rule";      // deliberately skipped

export type SectionCount = {
  section: SectionKey;
  source_key: SourceKey;
  status: SectionStatus;
  /** Items the source returned. */
  source: number;
  /** Items placed in the composition. */
  composed: number;
  detail?: string;
};

export type SourceRecord = { ok: boolean; payload: unknown };

export type BuildInput = {
  publication_date: string;
  edition: DaybookEdition;
  sources: Partial<Record<SourceKey, SourceRecord>>;
  /**
   * The special note assigned to this publication date, already checked
   * by cleanNote(). The compose route looks it up; nothing here decides
   * whether a note applies.
   */
  note?: SpecialNote | null;
};

export type BuildOutput = {
  composition: DaybookComposition;
  sections: SectionCount[];
};

export const FRIDAY_CONGRESS_NOTE =
  "Congress is typically out of session on Fridays, so the press gallery and committee schedules are skipped today.";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Day of week (0 = Sunday) for an ISO date, independent of server timezone. */
export function weekdayOf(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "2026-12-28" -> "December 28, 2026" (the form validation.ts requires in the subject). */
export function longDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function buildSubject(publication_date: string, edition: DaybookEdition): string {
  if (edition === "weekly") {
    return `DC Weekly Planner — Week of ${longDate(publication_date)}`;
  }
  return `DC Daybook — ${WEEKDAYS[weekdayOf(publication_date)]}, ${longDate(publication_date)}`;
}

type Raw = Record<string, unknown>;

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim().length > 0 ? v.trim() : null;

function ordinal(n: number): string {
  return ["first", "second", "third", "fourth", "fifth"][n - 1] ?? `#${n}`;
}

/** Build the one-line description for a Supreme Court argument. */
function scotusSummary(raw: Raw): string {
  const order = typeof raw.order === "number" ? raw.order : 1;
  const convenes = str(raw.convenes);
  const dockets = Array.isArray(raw.dockets)
    ? raw.dockets.filter((d): d is string => typeof d === "string")
    : [];
  const parts: string[] = [];
  if (order <= 1) {
    parts.push(convenes ? `Oral argument at ${convenes}` : "Oral argument");
  } else {
    parts.push(`Oral argument, ${ordinal(order)} case of the day`);
  }
  if (dockets.length > 0) parts.push(`No. ${dockets.join(", ")}`);
  const note = str(raw.note);
  if (note) parts.push(note);
  return parts.join(" · ");
}

/** Per-section mapping from the fetcher's item to the composition item. */
const MAPPERS: {
  [K in SectionKey]: { source: SourceKey; schema: z.ZodType; map: (raw: Raw) => unknown };
} = {
  weather: {
    source: "weather",
    schema: WeatherForecast,
    map: (r) => ({
      date: r.date, period: r.period, headline: r.headline, detail: r.detail,
      high_f: r.high_f, low_f: r.low_f, wind: r.wind, precip_pct: r.precip_pct,
      sunrise: r.sunrise, sunset: r.sunset, outlook: r.outlook, alerts: r.alerts, url: r.url,
    }),
  },
  movement_calendar: {
    source: "mip_calendar",
    schema: CalendarItem,
    map: (r) => ({
      title: r.title, start: r.start, end: r.end, location: r.location, url: r.url, organizer: r.organizer,
    }),
  },
  alert_dc: {
    source: "alert_dc",
    schema: AlertDcItem,
    map: (r) => ({ headline: r.headline, issued_at: r.issued_at, detail: r.detail, url: r.url }),
  },
  press_gallery: {
    source: "ebbs",
    schema: PressGalleryItem,
    map: (r) => ({
      time: r.time, start: r.start, description: r.description, location: r.location, category: r.category, url: r.url,
    }),
  },
  congress: {
    source: "congress",
    schema: CommitteeHearing,
    map: (r) => ({
      chamber: r.chamber, committee: r.committee, title: r.title, start: r.start, room: r.room, url: r.url,
    }),
  },
  scotus: {
    source: "scotus",
    schema: ScotusItem,
    map: (r) => ({ title: r.title, summary: scotusSummary(r), date: r.date, url: r.url }),
  },
  white_house: {
    source: "forth",
    schema: WhiteHouseItem,
    map: (r) => ({ time: r.time, start: r.start, description: r.description, pool_status: r.pool_status }),
  },
  mayor: {
    source: "mayor",
    schema: MayorItem,
    map: (r) => ({
      title: r.title, start: r.start, time: r.time, location: r.location, press: r.press, url: r.url,
    }),
  },
  dc_council: {
    source: "dc_council",
    schema: CouncilItem,
    map: (r) => ({ title: r.title, start: r.start, detail: r.detail, location: r.location, url: r.url }),
  },
};

/** Section order used for the count report (matches the email's order). */
export const SECTION_ORDER: SectionKey[] = [
  "weather",
  "movement_calendar",
  "alert_dc",
  "press_gallery",
  "congress",
  "scotus",
  "white_house",
  "mayor",
  "dc_council",
];

function buildSection(
  section: SectionKey,
  sources: BuildInput["sources"],
): { items: unknown[]; count: SectionCount } {
  const { source: source_key, schema, map } = MAPPERS[section];
  const rec = sources[source_key];
  const base = { section, source_key };

  if (!rec || !rec.ok) {
    return { items: [], count: { ...base, status: "source_failed", source: 0, composed: 0 } };
  }
  const rawItems = (rec.payload as { items?: unknown } | null)?.items;
  if (!Array.isArray(rawItems)) {
    return {
      items: [],
      count: { ...base, status: "bad_payload", source: 0, composed: 0, detail: "payload.items is not an array" },
    };
  }
  if (rawItems.length === 0) {
    return { items: [], count: { ...base, status: "empty", source: 0, composed: 0 } };
  }

  const items: unknown[] = [];
  const problems: string[] = [];
  rawItems.forEach((raw, i) => {
    if (typeof raw !== "object" || raw === null) {
      problems.push(`item ${i}: not an object`);
      return;
    }
    const parsed = schema.safeParse(map(raw as Raw));
    if (parsed.success) {
      items.push(parsed.data);
    } else {
      const issue = parsed.error.issues[0];
      problems.push(`item ${i}: ${issue?.path.join(".") || "(root)"} ${issue?.message ?? "invalid"}`);
    }
  });

  if (problems.length > 0) {
    return {
      items: [],
      count: {
        ...base,
        status: "bad_items",
        source: rawItems.length,
        composed: 0,
        detail: problems.slice(0, 3).join("; "),
      },
    };
  }
  return { items, count: { ...base, status: "included", source: rawItems.length, composed: items.length } };
}

export function buildComposition(input: BuildInput): BuildOutput {
  const fridayRule = input.edition === "daybook" && weekdayOf(input.publication_date) === 5;

  const built = {} as Record<SectionKey, unknown[]>;
  const sections: SectionCount[] = [];
  for (const section of SECTION_ORDER) {
    const { items, count } = buildSection(section, input.sources);
    if (fridayRule && (section === "congress" || section === "press_gallery")) {
      built[section] = [];
      sections.push({ ...count, status: "friday_rule", composed: 0 });
      continue;
    }
    if (section === "weather") {
      if (input.edition !== "daybook") {
        built[section] = [];
        sections.push({ ...count, status: "empty", source: 0, composed: 0, detail: "daily edition only" });
        continue;
      }
      // Yesterday's forecast under today's date is worse than no forecast.
      const wrongDay = (items as WeatherForecast[]).filter((w) => w.date !== input.publication_date);
      if (wrongDay.length > 0 || items.length > 1) {
        built[section] = [];
        sections.push({
          ...count,
          status: "bad_items",
          composed: 0,
          detail: items.length > 1
            ? `expected one forecast, got ${items.length}`
            : `forecast is for ${wrongDay[0].date}, not ${input.publication_date}`,
        });
        continue;
      }
    }
    built[section] = items;
    sections.push(count);
  }

  // Parsing through the full schema is the last line of defense: if this
  // throws, the compose route records the run as failed.
  const composition = DaybookComposition.parse({
    edition: input.edition,
    publication_date: input.publication_date,
    subject: buildSubject(input.publication_date, input.edition),
    intro: null,
    weather: built.weather,
    movement_calendar: built.movement_calendar,
    white_house: built.white_house,
    congress: built.congress,
    press_gallery: built.press_gallery,
    congress_note: fridayRule ? FRIDAY_CONGRESS_NOTE : null,
    scotus: built.scotus,
    mayor: built.mayor,
    dc_council: built.dc_council,
    alert_dc: built.alert_dc,
    note: input.note ?? null,
  });

  return { composition, sections };
}
