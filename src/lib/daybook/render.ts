/**
 * Deterministic HTML renderer for the Daybook and Weekly Planner.
 *
 * NO LLM in this path. Given a validated DaybookComposition, output
 * email-safe HTML. Empty sections are dropped (Patrick's preference:
 * omit non-substantive sections rather than showing "N/A").
 *
 * Layout: the MIP card design in the December 2026 style guide's colors
 * and type. A Pale Tint page, one white card per section with a Chartreuse
 * rule under a Royal Violet Work Sans heading in Title Case, a Royal Violet
 * time column, and an Ink footer. A special note for the day, if
 * an admin wrote one, sits above the first section. There is no header block;
 * Buttondown supplies the publication header. Email clients are strict,
 * so this is tables with inline styles only, and every colored cell
 * sets both `bgcolor` and `background-color`.
 *
 * For the Notion mirror, use renderForNotion() which skips weather
 * and produces a compact structure suitable for a Notion block payload.
 */

import type { DaybookComposition, DaybookEdition, SpecialNote, WeatherForecast } from "./types";

const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

export const MOVEMENT_CALENDAR_URL = "https://calendar.movementinfrastructureproject.org";
export const WH_POOL_REPORT_URL = "https://www.forth.news/whpool/Cbva3YjK27VrM6642eary";

/**
 * Brand colors, from the MIP style guide (December 2026): Royal Violet and
 * Chartreuse are the primaries, Ink is for text and the footer, Pale Tint for
 * backgrounds, Lavender a soft accent, Pink for highlight blocks only.
 * Text on Chartreuse is always Royal Violet or Ink, never white.
 * `muted` is Ink at reduced strength (the website's --mip-muted); it keeps
 * small text at 7:1 on white. `onDark` is the website's --mip-on-dark.
 */
export const BRAND = {
  page: "#F7F5FC",
  card: "#ffffff",
  accent: "#C2E812",
  violet: "#3D2877",
  ink: "#1B1236",
  muted: "#5b546e",
  band: "#F7F5FC",
  rule: "#e0dbee",
  lavender: "#A595D0",
  footer: "#1B1236",
  onDark: "#d9d3ea",
  alert: "#E60086",
  alertBg: "#F7F5FC",
} as const;

// Work Sans for everything: headlines ExtraBold 800, subheads Bold 700,
// buttons and labels SemiBold 600, body Regular 400. It loads where the mail
// client allows web fonts; elsewhere the text falls back to Arial, which
// draws 600 and up as bold.
const BODY_FONT = "'Work Sans',Arial,Helvetica,sans-serif";
const HEAD_FONT = BODY_FONT;
const FONT_LINK =
  '<link href="https://fonts.googleapis.com/css2?family=Work+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">';

const LINK_STYLE = `color:${BRAND.violet}`;
const TABLE = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';
const CARD_BG = `bgcolor="${BRAND.card}"`;
const cardCell = (style: string) => `${CARD_BG} style="background-color:${BRAND.card};${style}"`;

/** Work Sans heading or label in Title Case (section titles, day bands, outlook cards, footer). */
const labelStyle = (size: number, color: string, weight: 600 | 700 | 800 = 700) =>
  `font-family:${HEAD_FONT};font-weight:${weight};font-size:${size}px;line-height:1.3;color:${color}`;

/**
 * One section card. `body` is one or more complete <tr> rows. Returns ""
 * when there is no body, so an empty section never shows a bare heading.
 */
function section(title: string, body: string, subheading = ""): string {
  if (!body.trim()) return "";
  const sub = subheading
    ? `<tr><td ${cardCell(`padding:10px 20px 2px;font-family:${BODY_FONT};font-size:12px;line-height:1.45;color:${BRAND.muted}`)}>${subheading}</td></tr>`
    : "";
  return (
    `<table ${TABLE}>` +
    `<tr><td ${cardCell(`border-bottom:3px solid ${BRAND.accent};padding:14px 20px 10px`)}>` +
    `<h2 style="margin:0;${labelStyle(19, BRAND.violet, 800)}">${esc(title)}</h2></td></tr>` +
    sub +
    body +
    `<tr><td ${cardCell("height:8px;font-size:0;line-height:0")}>&nbsp;</td></tr>` +
    `<tr><td height="12" style="height:12px;font-size:0;line-height:0">&nbsp;</td></tr>` +
    `</table>`
  );
}

/** A full-width block of text inside a card. */
const textRow = (html: string) =>
  `<tr><td ${cardCell(`padding:12px 20px 6px;font-family:${BODY_FONT};font-size:14px;line-height:1.5;color:${BRAND.ink}`)}>${html}</td></tr>`;

/** True when an ET ISO timestamp is exactly midnight (an all-day entry). */
function isMidnight(iso: string): boolean {
  return /T00:00(:00)?(\.0+)?([+-]\d{2}:?\d{2}|Z)?$/.test(iso);
}

function clock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
}

/** The ET calendar date ("2026-12-28") of an ISO timestamp. */
function etDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** "Mon, Dec 28" for an ISO timestamp or ISO date, in ET. */
function dayLabel(iso: string): string {
  // A bare date has no time zone; anchor it at noon UTC so it cannot
  // slide to the previous day when formatted in ET.
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "America/New_York",
  });
}

/** Time-of-day label for the time column: "5:00 PM", or "All day". */
function timeLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  return isMidnight(iso) ? "All day" : clock(iso);
}

/** "Monday, January 4" for an ET calendar date ("2027-01-04"). */
function dayHeading(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "America/New_York",
  });
}

/** The ET calendar date of a timestamp or bare date; "" if unreadable. */
function dayOf(value: string | null | undefined): string {
  if (!value) return "";
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : etDate(value);
}

/** A small tag before a title. `text` is the label color that is readable on `color`. */
type Pill = { label: string; color: string; text: string };

/** One line in a section, before layout. All text is unescaped here. */
type Row = {
  /** ET date the item falls on; used for the weekly edition's day bands. */
  day: string;
  /** Text for the time column. Empty for every row drops the column. */
  time: string;
  /** Small second line under the time (e.g. the date of an older alert). */
  timeNote?: string;
  pill?: Pill;
  title: string;
  url?: string | null;
  /** Gray lines under the title. Empty entries are skipped. */
  meta?: (string | null | undefined)[];
};

function rowHtml(row: Row, showTime: boolean): string {
  const title = row.url
    ? `<a href="${esc(row.url)}" style="${LINK_STYLE};text-decoration:none;font-weight:600">${esc(row.title)}</a>`
    : `<span style="font-weight:600">${esc(row.title)}</span>`;
  const pill = row.pill
    ? `<span style="display:inline-block;background-color:${row.pill.color};color:${row.pill.text};font-family:${BODY_FONT};font-size:11px;line-height:1.3;font-weight:600;padding:2px 9px;border-radius:999px">${esc(row.pill.label)}</span> `
    : "";
  const meta = (row.meta ?? [])
    .filter((m): m is string => Boolean(m))
    .map((m) => `<div style="font-size:12px;line-height:1.45;color:${BRAND.muted};margin-top:2px">${esc(m)}</div>`)
    .join("");
  const content =
    `<td valign="top" style="padding:7px 0;font-family:${BODY_FONT};font-size:14px;line-height:1.4;color:${BRAND.ink}">` +
    `${pill}${title}${meta}</td>`;
  if (!showTime) return `<tr>${content}</tr>`;
  const note = row.timeNote
    ? `<div style="font-size:11px;font-weight:normal;color:${BRAND.muted};margin-top:2px">${esc(row.timeNote)}</div>`
    : "";
  return (
    `<tr><td width="110" valign="top" style="width:110px;padding:7px 12px 7px 0;font-family:${BODY_FONT};font-size:14px;line-height:1.4;font-weight:600;color:${BRAND.violet}">` +
    `${esc(row.time)}${note}</td>${content}</tr>`
  );
}

/** The ET calendar date `days` after an ISO date ("2026-12-31", 1 -> "2027-01-01"). */
function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Heading for one day's rows, or "" for no heading. */
type BandLabel = (day: string, dayCount: number) => string;

/** Weekly edition: one band per day, in the order the days first appear. */
const weeklyBand: BandLabel = (day, dayCount) =>
  // An item with no date gets its own band once other days are shown,
  // so it cannot read as part of the day above it.
  day ? dayHeading(day) : dayCount > 1 ? "Date not listed" : "";

/**
 * Daily edition, for a section that covers today and tomorrow: every row
 * sits under "Today" or "Tomorrow" so no reader has to work out the day.
 */
function todayTomorrowBand(publicationDate: string): BandLabel {
  const tomorrow = addDays(publicationDate, 1);
  return (day) => {
    if (!day) return "Date not listed";
    if (day === publicationDate) return `Today \u00b7 ${dayHeading(day)}`;
    if (day === tomorrow) return `Tomorrow \u00b7 ${dayHeading(day)}`;
    return dayHeading(day);
  };
}

/**
 * Lay out a section's rows. The daily edition is a flat list unless the
 * section passes `dailyBand`. The weekly edition groups rows under a gray
 * band for each day, in the order the days first appear, so no line needs
 * its own date.
 */
function renderRows(rows: Row[], edition: DaybookEdition, dailyBand?: BandLabel): string {
  if (rows.length === 0) return "";
  const showTime = rows.some((r) => r.time);
  const span = showTime ? ' colspan="2"' : "";
  const lines: string[] = [];
  const bandFor = edition === "weekly" ? weeklyBand : dailyBand;
  if (bandFor) {
    const days: string[] = [];
    for (const r of rows) if (!days.includes(r.day)) days.push(r.day);
    // Daily bands always run in date order, undated last, whatever order
    // the source listed the rows in.
    if (edition !== "weekly") days.sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
    for (const day of days) {
      const band = bandFor(day, days.length);
      if (band) {
        lines.push(
          `<tr><td${span} bgcolor="${BRAND.band}" style="background-color:${BRAND.band};padding:6px 10px;${labelStyle(13, BRAND.violet)}">` +
          `${esc(band)}</td></tr>`,
        );
      }
      for (const r of rows) if (r.day === day) lines.push(rowHtml(r, showTime));
    }
  } else {
    for (const r of rows) lines.push(rowHtml(r, showTime));
  }
  return `<tr><td ${cardCell("padding:6px 20px 2px")}><table ${TABLE}>${lines.join("")}</table></td></tr>`;
}

/**
 * Inline formatting for a special note: [text](https://...) links,
 * **bold**, and bare web addresses. Everything else is escaped, so a
 * note can never inject markup.
 */
const NOTE_INLINE =
  /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)|\*\*([^*\n]+)\*\*|(https?:\/\/[^\s<>"']+)/gi;

function noteInline(text: string, inBold = false): string {
  const link = (href: string, label: string) =>
    `<a href="${esc(href)}" style="${LINK_STYLE};font-weight:600">${esc(label)}</a>`;
  let out = "";
  let last = 0;
  for (const m of text.matchAll(NOTE_INLINE)) {
    const at = m.index ?? 0;
    out += esc(text.slice(last, at));
    if (m[1] !== undefined) {
      out += link(m[2], m[1]);
    } else if (m[3] !== undefined) {
      out += inBold ? esc(m[0]) : `<strong>${noteInline(m[3], true)}</strong>`;
    } else {
      // A bare address: keep sentence punctuation out of the link.
      const tail = m[4].match(/[.,;:!?)\]]+$/)?.[0] ?? "";
      const url = tail ? m[4].slice(0, -tail.length) : m[4];
      out += link(url, url) + esc(tail);
    }
    last = at + m[0].length;
  }
  return out + esc(text.slice(last));
}

/**
 * The special note card. It sits above every section, with a blue edge
 * so it reads as a message rather than a listing. Exported so
 * validation.ts can confirm this exact block is in the email.
 */
export function renderNoteBlock(note: SpecialNote): string {
  const paragraphs = note.body
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map((p) => p.split("\n").map((line) => noteInline(line.trim())).join("<br>"));
  const body = paragraphs
    .map((p, i) => `<div style="margin:${i === 0 ? "0" : "12px 0 0"}">${p}</div>`)
    .join("");
  const headline = note.headline
    ? `<div style="font-family:${HEAD_FONT};font-weight:800;font-size:19px;line-height:1.3;color:${BRAND.violet};margin:0 0 8px">${esc(note.headline)}</div>`
    : "";
  const button = note.button_label && note.button_url
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px"><tr>` +
      `<td bgcolor="${BRAND.violet}" style="background-color:${BRAND.violet};border-radius:999px">` +
      `<a href="${esc(note.button_url)}" style="display:inline-block;padding:11px 24px;font-family:${BODY_FONT};font-size:14px;line-height:1.3;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px">${esc(note.button_label)}</a>` +
      `</td></tr></table>`
    : "";
  return (
    `<table ${TABLE}>` +
    `<tr><td ${cardCell(`border-left:4px solid ${BRAND.violet};padding:16px 20px 18px;font-family:${BODY_FONT};font-size:15px;line-height:1.55;color:${BRAND.ink}`)}>` +
    `${headline}${body}${button}</td></tr>` +
    `<tr><td height="12" style="height:12px;font-size:0;line-height:0">&nbsp;</td></tr>` +
    `</table>`
  );
}

/** The page shell every email (and the admin form's note preview) sits in. */
function shell(inner: string): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">${FONT_LINK}</head>` +
    `<body style="margin:0;padding:0;background-color:${BRAND.page}">` +
    `<table ${TABLE} bgcolor="${BRAND.page}" style="background-color:${BRAND.page}"><tr><td align="center" style="padding:20px 10px">` +
    `<table role="presentation" width="620" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:620px"><tr><td align="left">` +
    inner +
    `</td></tr></table></td></tr></table></body></html>`
  );
}

/** Just the note card on the email's page background, for the admin form. */
export function renderNotePreviewHtml(note: SpecialNote): string {
  return shell(renderNoteBlock(note));
}

// Chamber tags use palette colors only, each with a label color that is
// readable on it: white on Royal Violet, Royal Violet on Chartreuse (never
// white), Ink on Lavender.
const CHAMBER_PILL: Record<"house" | "senate" | "joint", { color: string; text: string }> = {
  house: { color: BRAND.accent, text: BRAND.violet },
  senate: { color: BRAND.violet, text: "#ffffff" },
  joint: { color: BRAND.lavender, text: BRAND.ink },
};

export function renderEmailHtml(comp: DaybookComposition): string {
  const ed = comp.edition;
  const parts: string[] = [];
  /** A free-form display time if the source gave one, else the clock time. */
  const shownTime = (time: string | null | undefined, start: string | null | undefined) =>
    time || timeLabel(start);

  // A special note for this date leads everything, weather included.
  if (comp.note) parts.push(renderNoteBlock(comp.note));

  if (comp.intro) {
    parts.push(
      `<table ${TABLE}><tr><td style="padding:0 20px 12px;font-family:${BODY_FONT};font-size:14px;line-height:1.5;color:${BRAND.ink}">${esc(comp.intro)}</td></tr></table>`,
    );
  }

  // Weather leads the daily edition. Never rendered for Notion.
  if (ed === "daybook" && comp.weather.length > 0) {
    parts.push(section(
      "Weather",
      renderWeather(comp.weather[0]),
      comp.weather[0].url
        ? `Forecast from the <a href="${esc(comp.weather[0].url)}" style="${LINK_STYLE}">National Weather Service</a>.`
        : "Forecast from the National Weather Service.",
    ));
  }

  parts.push(section(
    "Movement Calendar",
    renderRows(comp.movement_calendar.map((it): Row => ({
      day: dayOf(it.start),
      time: timeLabel(it.start),
      title: it.title,
      url: it.url,
      // The calendar feed's organizer field can carry a bare email address
      // (ICS "mailto:"). Never print someone's address in the newsletter.
      meta: [[it.location, it.organizer?.includes("@") ? null : it.organizer].filter(Boolean).join(" · ")],
      // The daily edition lists today's and tomorrow's events under their
      // own headings.
    })), ed, todayTomorrowBand(comp.publication_date)),
    `From the Movement Infrastructure Project's Movement Calendar. ` +
      `<a href="${MOVEMENT_CALENDAR_URL}" style="${LINK_STYLE}">Click here</a> ` +
      `to see what's happening in our movement or to submit your event!`,
  ));

  parts.push(section(
    "AlertDC",
    renderRows(comp.alert_dc.map((it): Row => {
      const day = dayOf(it.issued_at);
      return {
        day,
        time: clock(it.issued_at),
        // The daily edition also carries the previous day's alerts; say so.
        timeNote: ed === "daybook" && day !== comp.publication_date ? dayLabel(it.issued_at) : undefined,
        title: it.headline,
        url: it.url,
        meta: [it.detail],
      };
    }), ed),
    "Official District alerts, by time issued. Crime alerts are not included.",
  ));

  if (comp.congress_note) {
    parts.push(section("Congress", textRow(esc(comp.congress_note))));
  }

  parts.push(section("Congressional Press Pool", renderRows(comp.press_gallery.map((it): Row => ({
    day: dayOf(it.start),
    time: shownTime(it.time, it.start),
    title: it.description,
    url: it.url,
    meta: [[it.location, it.category].filter(Boolean).join(" · ")],
  })), ed)));

  parts.push(section("Congressional Committee Schedule", renderRows(comp.congress.map((it): Row => ({
    day: dayOf(it.start),
    time: timeLabel(it.start),
    pill: { label: chamberLabel(it.chamber), ...CHAMBER_PILL[it.chamber] },
    title: clip(it.title, CONGRESS_TITLE_LIMIT),
    url: it.url,
    meta: [[committeeLabel(it.chamber, it.committee), it.room].filter(Boolean).join(" · ")],
  })), ed)));

  parts.push(section("Supreme Court", renderRows(comp.scotus.map((it): Row => ({
    day: dayOf(it.date),
    time: "",
    title: it.title,
    url: it.url,
    meta: [it.summary],
  })), ed)));

  parts.push(section(
    "Trump's Schedule",
    renderRows(comp.white_house.map((it): Row => ({
      day: dayOf(it.start),
      time: shownTime(it.time, it.start),
      title: it.description,
      meta: [it.pool_status],
    })), ed),
    `Check out the <a href="${WH_POOL_REPORT_URL}" style="${LINK_STYLE}">White House Press Pool Report</a> ` +
      `for live updates on what Trump's up to`,
  ));

  parts.push(section("Mayor's Office", renderRows(comp.mayor.map((it): Row => ({
    day: dayOf(it.start),
    time: shownTime(it.time, it.start),
    title: it.title,
    url: it.url,
    meta: [[it.location, it.press].filter(Boolean).join(" · ")],
  })), ed)));

  parts.push(section("DC Council", renderRows(comp.dc_council.map((it): Row => ({
    day: dayOf(it.start),
    time: timeLabel(it.start),
    title: it.title,
    url: it.url,
    meta: [it.location, it.detail],
  })), ed)));

  const footer =
    `<table ${TABLE}><tr><td bgcolor="${BRAND.footer}" style="background-color:${BRAND.footer};padding:18px 20px">` +
    `<div style="${labelStyle(16, BRAND.accent, 800)}">${ed === "weekly" ? "DC Weekly Planner" : "DC Daybook"}</div>` +
    `<div style="font-family:${BODY_FONT};font-size:12px;line-height:1.5;color:${BRAND.onDark};margin-top:4px">Movement Infrastructure Project</div>` +
    `</td></tr></table>`;

  return shell(parts.filter(Boolean).join("") + footer);
}

function chamberLabel(chamber: "house" | "senate" | "joint"): string {
  return { house: "House", senate: "Senate", joint: "Joint" }[chamber];
}

/**
 * api.congress.gov committee names usually already start with the chamber
 * ("Senate Judiciary"), so only add it when it is missing. "Committee" is
 * the fetcher's placeholder for a meeting with no committee listed.
 */
function committeeLabel(chamber: "house" | "senate" | "joint", committee: string): string {
  const label = chamberLabel(chamber);
  const name = committee.trim();
  if (!name || name === "Committee") return label;
  return name.toLowerCase().startsWith(label.toLowerCase()) ? name : `${label} ${name}`;
}

/**
 * Committee meeting titles can run to thousands of characters (a business
 * meeting lists every bill and nominee). Show the opening and link to the
 * full listing. This shortens the text of an item; it never removes one.
 */
const CONGRESS_TITLE_LIMIT = 280;

function clip(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

const temp = (n: number) => `${n}°`;

/** Icon for an NWS short forecast. Most specific match first. */
const WEATHER_ICONS: [RegExp, string][] = [
  [/thunder|t-storm/i, "\u26C8\uFE0F"],
  [/snow|sleet|flurr|wintry|\bice\b|freezing/i, "\uD83C\uDF28\uFE0F"],
  [/rain|shower|drizzle/i, "\uD83C\uDF27\uFE0F"],
  [/fog|haze|smoke/i, "\uD83C\uDF2B\uFE0F"],
  [/mostly (sunny|clear)/i, "\uD83C\uDF24\uFE0F"],
  [/partly (sunny|cloudy)/i, "\u26C5"],
  [/cloud|overcast/i, "\u2601\uFE0F"],
  [/wind|breez|blust/i, "\uD83D\uDCA8"],
  [/sunny|clear|fair/i, "\u2600\uFE0F"],
];
const SUN_ICONS = new Set(["\u2600\uFE0F", "\uD83C\uDF24\uFE0F", "\u26C5"]);
export function weatherIcon(summary: string, night = false): string {
  for (const [pattern, icon] of WEATHER_ICONS) {
    if (pattern.test(summary)) {
      // A clear or partly clear night gets a moon rather than a sun.
      return night && SUN_ICONS.has(icon) ? "\uD83C\uDF19" : icon;
    }
  }
  return "";
}

/**
 * The weather card body: active NWS alerts, the forecast lead, a strip of
 * conditions, then the outlook cards. Everything comes straight from the
 * forecast; nothing is written or summarized here.
 */
function renderWeather(w: WeatherForecast): string {
  const out: string[] = [];

  if (w.alerts.length > 0) {
    const banners = w.alerts.map((a) => {
      const until = a.ends
        ? ` until ${w.date === etDate(a.ends) ? clock(a.ends) : `${dayLabel(a.ends)}, ${clock(a.ends)}`}`
        : "";
      return (
        `<tr><td bgcolor="${BRAND.alertBg}" style="background-color:${BRAND.alertBg};border-left:4px solid ${BRAND.alert};padding:8px 12px;font-family:${BODY_FONT};font-size:14px;line-height:1.4;color:${BRAND.ink}">` +
        `<strong>${esc(a.event)}</strong>${esc(until)}</td></tr>` +
        `<tr><td height="6" style="height:6px;font-size:0;line-height:0">&nbsp;</td></tr>`
      );
    }).join("");
    out.push(`<tr><td ${cardCell("padding:12px 20px 0")}><table ${TABLE}>${banners}</table></td></tr>`);
  }

  // The forecast's own short headline ("Mostly Sunny"), in the case NWS wrote it.
  const lead = w.headline.replace(/[.\s]+$/, "");
  out.push(textRow(`<strong>${esc(lead)}.</strong>${w.detail ? ` ${esc(w.detail)}` : ""}`));

  // precip_pct is not shown: the NWS sentence above already states the
  // chance, rounded differently (e.g. 90% in the text, 87 in the data).
  const hasHigh = typeof w.high_f === "number";
  const hasLow = typeof w.low_f === "number";
  const stats: [string, string][] = [];
  if (hasHigh && hasLow) stats.push([`${temp(w.high_f as number)} / ${temp(w.low_f as number)}`, "High / Low"]);
  else if (hasHigh) stats.push([temp(w.high_f as number), "High"]);
  else if (hasLow) stats.push([temp(w.low_f as number), "Low"]);
  if (w.wind) stats.push([w.wind, "Wind"]);
  if (w.sunrise) stats.push([w.sunrise, "Sunrise"]);
  if (w.sunset) stats.push([w.sunset, "Sunset"]);
  if (stats.length > 0) {
    const cells = stats.map(([value, label], i) =>
      `<td align="center" valign="top" ${cardCell(`padding:8px 4px;font-family:${BODY_FONT};font-size:13px;line-height:1.35;color:${BRAND.ink}${i > 0 ? `;border-left:1px solid ${BRAND.rule}` : ""}`)}>` +
      `<strong>${esc(value)}</strong><div style="font-size:11px;color:${BRAND.muted}">${esc(label)}</div></td>`,
    ).join("");
    out.push(
      `<tr><td ${cardCell("padding:4px 20px 6px")}><table ${TABLE} style="border-top:1px solid ${BRAND.rule};border-bottom:1px solid ${BRAND.rule}"><tr>${cells}</tr></table></td></tr>`,
    );
  }

  if (w.outlook.length > 0) {
    const width = Math.floor(100 / w.outlook.length);
    const cells = w.outlook.map((o, i) => {
      const night = typeof o.high_f !== "number";
      const icon = weatherIcon(o.summary, night);
      const temps = night
        ? (typeof o.low_f === "number" ? `Low ${temp(o.low_f)}` : "")
        : `${temp(o.high_f as number)}${typeof o.low_f === "number" ? ` / ${temp(o.low_f)}` : ""}`;
      return (
        (i > 0 ? `<td width="6" style="width:6px;font-size:0;line-height:0">&nbsp;</td>` : "") +
        `<td width="${width}%" align="center" valign="top" bgcolor="${BRAND.page}" style="background-color:${BRAND.page};padding:12px 8px;font-family:${BODY_FONT};font-size:13px;line-height:1.4;color:${BRAND.ink}">` +
        `<div style="${labelStyle(13, BRAND.violet)}">${esc(o.label)}</div>` +
        (icon ? `<div style="font-size:22px;line-height:1.3;margin-top:4px">${icon}</div>` : "") +
        `<div style="font-weight:600;margin-top:2px">${esc(temps)}</div>` +
        `<div style="font-size:12px;color:${BRAND.muted};margin-top:2px">${esc(o.summary)}</div></td>`
      );
    }).join("");
    out.push(`<tr><td ${cardCell("padding:8px 20px 8px")}><table ${TABLE}><tr>${cells}</tr></table></td></tr>`);
  }
  return out.join("");
}

/**
 * Compact Notion-mirror JSON. Weather is stripped per user preference.
 * The API route posts this to Notion via MCP or the Notion REST API.
 */
export function renderForNotion(comp: DaybookComposition) {
  return {
    edition: comp.edition,
    publication_date: comp.publication_date,
    subject: comp.subject,
    intro: comp.intro,
    // weather intentionally omitted
    sections: {
      movement_calendar: comp.movement_calendar,
      alert_dc: comp.alert_dc,
      press_gallery: comp.press_gallery,
      congress: comp.congress,
      scotus: comp.scotus,
      white_house: comp.white_house,
      mayor: comp.mayor,
      dc_council: comp.dc_council,
    },
  };
}
