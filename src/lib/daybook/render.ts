/**
 * Deterministic HTML renderer for the Daybook and Weekly Planner.
 *
 * NO LLM in this path. Given a validated DaybookComposition, output
 * email-safe HTML. Empty sections are dropped (Patrick's preference:
 * omit non-substantive sections rather than showing "N/A").
 *
 * For the Notion mirror, use renderForNotion() which skips weather
 * and produces a compact structure suitable for a Notion block payload.
 */

import type { DaybookComposition, DaybookEdition } from "./types";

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

const LINK_STYLE = "color:#1663a2";
const MUTED_STYLE = "color:#666";

function section(title: string, body: string, subheading = ""): string {
  if (!body.trim()) return "";
  const sub = subheading
    ? `<p style="margin:0 0 8px;font-size:13px;${MUTED_STYLE}">${subheading}</p>`
    : "";
  return `<section style="margin:24px 0"><h2 style="font-size:18px;margin:0 0 8px">${esc(title)}</h2>${sub}${body}</section>`;
}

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

/**
 * When an item happens, as shown at the start of its line.
 * Daily edition: "5:00 PM" (or "All day"). Weekly: "Mon, Dec 28 · 5:00 PM".
 */
function whenLabel(iso: string | null | undefined, edition: DaybookEdition): string {
  if (!iso) return "";
  const allDay = isMidnight(iso);
  if (edition === "weekly") {
    return allDay ? dayLabel(iso) : `${dayLabel(iso)} · ${clock(iso)}`;
  }
  return allDay ? "All day" : clock(iso);
}

/** Prefix a free-form display time with the day, for the weekly edition. */
function displayTime(
  time: string | null | undefined,
  start: string | null | undefined,
  edition: DaybookEdition,
): string {
  const t = time ?? "";
  if (edition === "weekly" && start) return t ? `${dayLabel(start)} · ${t}` : dayLabel(start);
  return t || whenLabel(start, edition);
}

function linked(text: string, url: string | null | undefined): string {
  return url ? `<a href="${esc(url)}" style="${LINK_STYLE}">${esc(text)}</a>` : esc(text);
}

const when = (label: string) => (label ? `<strong>${esc(label)}</strong> — ` : "");
const muted = (text: string | null | undefined) =>
  text ? `<br><span style="${MUTED_STYLE}">${esc(text)}</span>` : "";

export function renderEmailHtml(comp: DaybookComposition): string {
  const ed = comp.edition;
  const parts: string[] = [];

  if (comp.intro) {
    parts.push(`<p style="margin:0 0 16px">${esc(comp.intro)}</p>`);
  }

  // Weather is email-only. Never rendered for Notion.
  if (ed === "daybook" && comp.weather_email_only) {
    const w = comp.weather_email_only;
    const range = w.high_f && w.low_f ? ` — ${w.low_f}° / ${w.high_f}°` : "";
    parts.push(section("Weather", `<p style="margin:0">${esc(w.summary)}${esc(range)}</p>`));
  }

  parts.push(section(
    "Movement Calendar",
    renderList(comp.movement_calendar, (it) =>
      `${when(whenLabel(it.start, ed))}${linked(it.title, it.url)}` +
      // The calendar feed's organizer field can carry a bare email address
      // (ICS "mailto:"). Never print someone's address in the newsletter.
      muted([it.location, it.organizer?.includes("@") ? null : it.organizer].filter(Boolean).join(" · ")),
    ),
    `From the Movement Infrastructure Project's Movement Calendar. ` +
      `<a href="${MOVEMENT_CALENDAR_URL}" style="${LINK_STYLE}">Click here</a> ` +
      `to see what's happening in our movement or to submit your event!`,
  ));

  parts.push(section("AlertDC", renderList(comp.alert_dc, (it) =>
    `${when(ed === "weekly" ? whenLabel(it.issued_at, ed) : `Issued ${dayLabel(it.issued_at)}, ${clock(it.issued_at)}`)}` +
    `${linked(it.headline, it.url)}${muted(it.detail)}`,
  )));

  if (comp.congress_note) {
    parts.push(section("Congress", `<p style="margin:0">${esc(comp.congress_note)}</p>`));
  }

  parts.push(section("Congressional Press Pool", renderList(comp.press_gallery, (it) =>
    `${when(displayTime(it.time, it.start, ed))}${linked(it.description, it.url)}` +
    muted([it.location, it.category].filter(Boolean).join(" · ")),
  )));

  parts.push(section("Congressional Committee Schedule", renderList(comp.congress, (it) =>
    `${when(whenLabel(it.start, ed))}${linked(clip(it.title, CONGRESS_TITLE_LIMIT), it.url)}` +
    muted([committeeLabel(it.chamber, it.committee), it.room].filter(Boolean).join(" · ")),
  )));

  parts.push(section("Supreme Court", renderList(comp.scotus, (it) =>
    `${when(ed === "weekly" && it.date ? dayLabel(it.date) : "")}${linked(it.title, it.url)}${muted(it.summary)}`,
  )));

  parts.push(section(
    "Trump's Schedule",
    renderList(comp.white_house, (it) =>
      `${when(displayTime(it.time, it.start, ed))}${esc(it.description)}${muted(it.pool_status)}`,
    ),
    `Check out the <a href="${WH_POOL_REPORT_URL}" style="${LINK_STYLE}">White House Press Pool Report</a> ` +
      `for live updates on what Trump's up to`,
  ));

  parts.push(section("Mayor's Office", renderList(comp.mayor, (it) =>
    `${when(displayTime(it.time, it.start, ed))}${linked(it.title, it.url)}` +
    muted([it.location, it.press].filter(Boolean).join(" · ")),
  )));

  parts.push(section("DC Council", renderList(comp.dc_council, (it) =>
    `${when(whenLabel(it.start, ed))}${linked(it.title, it.url)}` +
    muted(it.location) + muted(it.detail),
  )));

  return `<!doctype html><html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#111">${parts.filter(Boolean).join("")}</body></html>`;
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

function renderList<T>(items: T[], line: (it: T) => string): string {
  if (items.length === 0) return "";
  const lis = items.map((it) => `<li style="margin:8px 0">${line(it)}</li>`).join("");
  return `<ul style="padding-left:20px;margin:0">${lis}</ul>`;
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
