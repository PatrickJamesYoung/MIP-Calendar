/**
 * Daybook types + Zod schemas.
 *
 * The composition is built deterministically from the fetched source
 * payloads (see `build.ts`) and MUST validate against
 * `DaybookComposition`. If validation fails, the run is marked `failed`
 * and no send happens. Never loosen these schemas without also updating
 * the pre-send validator in `validation.ts`.
 */

import { z } from "zod";

export type DaybookEdition = "daybook" | "weekly";

/**
 * A timestamp the renderer can actually format. An empty or unparseable
 * value would otherwise print as raw text (or nothing) next to the item.
 */
const Timestamp = z.string().refine((v) => !Number.isNaN(Date.parse(v)), {
  message: "not a parseable date/time",
});

/** A single item on the movement calendar. Sourced from mip-calendar ICS. */
// Inner optional fields use .nullish() (accepts null AND undefined)
// because the Python fetchers emit `null` for unknown values rather than
// omitting keys, and a plain .optional() rejects null.
export const CalendarItem = z.object({
  title: z.string().min(1),
  start: Timestamp,            // ISO 8601 in America/New_York
  end: z.string().nullish(),
  location: z.string().nullish(),
  url: z.string().url().nullish(),
  organizer: z.string().nullish(),
});
export type CalendarItem = z.infer<typeof CalendarItem>;

/** A congressional committee hearing. Sourced from Congress.gov API. */
export const CommitteeHearing = z.object({
  chamber: z.enum(["house", "senate", "joint"]),
  committee: z.string().min(1),
  title: z.string().min(1),
  start: Timestamp,
  room: z.string().nullish(),
  url: z.string().url().nullish(),
});
export type CommitteeHearing = z.infer<typeof CommitteeHearing>;

/** WH press-pool guidance item (Forth primary, FactBase fallback). */
export const WhiteHouseItem = z.object({
  time: z.string(),             // free-form ("10:15 AM ET") — pool text is inconsistent
  start: z.string().nullish(),  // ISO 8601 ET; lets the weekly edition label the day
  description: z.string().min(1),
  pool_status: z.string().nullish(),
});
export type WhiteHouseItem = z.infer<typeof WhiteHouseItem>;

/** A congressional press-gallery entry. Sourced from the Senate EBBS page. */
export const PressGalleryItem = z.object({
  time: z.string(),             // display string ("3:00 PM")
  start: z.string().nullish(),
  description: z.string().min(1),
  location: z.string().nullish(),
  category: z.string().nullish(),
  url: z.string().url().nullish(),
});
export type PressGalleryItem = z.infer<typeof PressGalleryItem>;

/** A Supreme Court oral argument. Sourced from the Court's argument calendar. */
export const ScotusItem = z.object({
  title: z.string().min(1),
  summary: z.string(),
  date: z.string().nullish(),   // ISO date (YYYY-MM-DD)
  url: z.string().url().nullish(),
});
export type ScotusItem = z.infer<typeof ScotusItem>;

/** An event on the Mayor's public calendar. */
export const MayorItem = z.object({
  title: z.string().min(1),
  start: z.string().nullish(),
  time: z.string().nullish(),   // display string ("11:00 AM")
  location: z.string().nullish(),
  press: z.string().nullish(),  // e.g. "Open Press"
  url: z.string().url().nullish(),
});
export type MayorItem = z.infer<typeof MayorItem>;

/** A DC Council hearing, roundtable, or meeting. */
export const CouncilItem = z.object({
  title: z.string().min(1),
  start: Timestamp,
  detail: z.string().nullish(), // topics / bills on the agenda
  location: z.string().nullish(),
  url: z.string().url().nullish(),
});
export type CouncilItem = z.infer<typeof CouncilItem>;

/** An AlertDC notice. Crime alerts are excluded upstream by the fetcher. */
export const AlertDcItem = z.object({
  headline: z.string().min(1),
  issued_at: Timestamp,
  detail: z.string().nullish(),
  url: z.string().url().nullish(),
});
export type AlertDcItem = z.infer<typeof AlertDcItem>;

/** One card in the weather outlook (tonight, tomorrow, the day after). */
export const WeatherOutlook = z.object({
  label: z.string().min(1),     // "Tonight", "Tuesday"
  high_f: z.number().int().nullish(),
  low_f: z.number().int().nullish(),
  summary: z.string().min(1),
});
export type WeatherOutlook = z.infer<typeof WeatherOutlook>;

/** An active National Weather Service alert for the District. */
export const WeatherAlert = z.object({
  event: z.string().min(1),     // "Wind Advisory"
  ends: Timestamp.nullish(),
  severity: z.string().nullish(),
});
export type WeatherAlert = z.infer<typeof WeatherAlert>;

/**
 * The National Weather Service forecast for the publication day. `date`
 * is checked against the publication date in build.ts so a forecast for
 * the wrong day is never printed.
 */
export const WeatherForecast = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  period: z.string().min(1),    // "Today", "This Afternoon", "Tonight"
  headline: z.string().min(1),  // NWS short forecast, e.g. "Mostly Sunny"
  detail: z.string().nullish(), // NWS detailed forecast sentence(s)
  high_f: z.number().int().nullish(),
  low_f: z.number().int().nullish(),
  wind: z.string().nullish(),
  precip_pct: z.number().int().min(0).max(100).nullish(),
  sunrise: z.string().nullish(),
  sunset: z.string().nullish(),
  outlook: z.array(WeatherOutlook).max(4),
  alerts: z.array(WeatherAlert),
  url: z.string().url().nullish(),
});
export type WeatherForecast = z.infer<typeof WeatherForecast>;

/**
 * A note an admin assigned to this publication date. Shown at the very
 * top of the email. `body` is plain text with blank-line paragraphs,
 * **bold**, and [text](https://...) links; render.ts turns it into HTML.
 */
export const SpecialNote = z.object({
  headline: z.string().min(1).max(120).nullish(),
  body: z.string().min(1).max(3000),
  button_label: z.string().min(1).max(40).nullish(),
  button_url: z.string().url().nullish(),
});
export type SpecialNote = z.infer<typeof SpecialNote>;

/**
 * The full composed briefing. Empty arrays are allowed and mean "section
 * omitted" — the renderer drops empty sections per Patrick's preference
 * (no "N/A" filler in Notion or email).
 */
export const DaybookComposition = z.object({
  edition: z.enum(["daybook", "weekly"]),
  publication_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  subject: z.string().min(1),
  intro: z.string().nullish(),
  movement_calendar: z.array(CalendarItem),
  white_house: z.array(WhiteHouseItem),
  congress: z.array(CommitteeHearing),
  press_gallery: z.array(PressGalleryItem),
  // Shown in place of the two congressional sections when they are
  // deliberately skipped (the Friday rule).
  congress_note: z.string().nullish(),
  scotus: z.array(ScotusItem),
  mayor: z.array(MayorItem),
  dc_council: z.array(CouncilItem),
  alert_dc: z.array(AlertDcItem),
  // Zero or one forecast (daily edition only). Kept as an array so it is
  // counted and checked like every other section. Rendered in the email;
  // renderForNotion() leaves it out.
  weather: z.array(WeatherForecast).max(1).default([]),
  // The special note for this date, if an admin wrote one. Absent on
  // drafts composed before 2026-12-29.
  note: SpecialNote.nullish(),
});
export type DaybookComposition = z.infer<typeof DaybookComposition>;

/** Source keys — used as `daybook_sources.source_key`. */
export const SOURCE_KEYS = [
  "weather",
  "mip_calendar",
  "forth",
  "congress",
  "ebbs",
  "alert_dc",
  "scotus",
  "mayor",
  "dc_council",
] as const;
export type SourceKey = (typeof SOURCE_KEYS)[number];

/** Which sources are hard-required. If any hard source fails, the run aborts. */
export const HARD_REQUIRED_SOURCES: SourceKey[] = ["mip_calendar"];

/** At least one of these must succeed.
 *
 * Formerly `[["forth", "factbase"]]` when the FactBase HTML scraper served
 * as a fallback for forth.news. Now the WH source is the Rollcall/Factba.se
 * Google Calendar ICS read directly by the `forth` fetcher, and the old
 * `fetch_factbase_wh` scraper has been removed, so the WH gate is just
 * `forth` on its own; empty output is tolerated by the compose gate. */
export const AT_LEAST_ONE_OF: SourceKey[][] = [];
