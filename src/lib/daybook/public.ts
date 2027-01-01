/**
 * Rules for the public Daybook page (/daybook). Pure functions, no I/O.
 *
 * An edition is shown on the web when ALL of these hold:
 *   - its draft passed every validation check,
 *   - the run that built it started on the edition's own publication day
 *     (Eastern time), so a test or a re-run made on another day never shows,
 *   - its publication date is not in the future and not before WEB_START.
 * Sending is not required: the page posts as soon as the morning draft passes,
 * whether or not the email goes out.
 *
 * If a date has several runs, the newest one with a passing draft wins. A later
 * run that fails does not take down an earlier good edition.
 */

import type { DaybookEdition } from "./types";

/** First publication date shown on the web. Earlier runs were build tests. */
export const WEB_START = "2026-12-29";

export const SIGNUP_URL = "https://buttondown.com/MovementInfrastructureProject";

export type PublicRunRow = {
  id: string;
  publication_date: string;
  edition: DaybookEdition;
  started_at: string;
};

export type PublicDraftRow = {
  run_id: string;
  subject: string | null;
  passed: unknown;
};

export type PublicEdition = {
  date: string;
  edition: DaybookEdition;
  run_id: string;
  subject: string;
};

const ET_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });

/** The Eastern-time calendar date (YYYY-MM-DD) of an ISO timestamp. */
export function etDate(iso: string): string | null {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? null : ET_DATE.format(t);
}

export function editionName(edition: DaybookEdition): string {
  return edition === "weekly" ? "DC Weekly Planner" : "DC Daybook";
}

/** Newest first. One entry per date and edition. */
export function publishedEditions(
  runs: PublicRunRow[],
  drafts: PublicDraftRow[],
  today: string,
  webStart: string = WEB_START,
): PublicEdition[] {
  const passing = new Map<string, PublicDraftRow>();
  for (const d of drafts) if (d.passed === true || d.passed === "true") passing.set(d.run_id, d);

  const best = new Map<string, { run: PublicRunRow; draft: PublicDraftRow }>();
  for (const run of runs) {
    const draft = passing.get(run.id);
    if (!draft) continue;
    if (run.publication_date < webStart || run.publication_date > today) continue;
    if (etDate(run.started_at) !== run.publication_date) continue;
    const key = `${run.publication_date}|${run.edition}`;
    const held = best.get(key);
    if (!held || run.started_at > held.run.started_at) best.set(key, { run, draft });
  }

  return [...best.values()]
    .map(({ run, draft }) => ({
      date: run.publication_date,
      edition: run.edition,
      run_id: run.id,
      subject: draft.subject?.trim() || editionName(run.edition),
    }))
    .sort((a, b) => (a.date === b.date ? a.edition.localeCompare(b.edition) : a.date < b.date ? 1 : -1));
}

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const SHORT_DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

const asUtc = (isoDate: string) => new Date(`${isoDate}T12:00:00Z`);
export const longDate = (isoDate: string) => DAY.format(asUtc(isoDate));
export const shortDate = (isoDate: string) => SHORT_DAY.format(asUtc(isoDate));

/** The heading shown above an edition. */
export function editionHeading(e: Pick<PublicEdition, "date" | "edition">): string {
  return e.edition === "weekly" ? `Week of ${longDate(e.date).replace(/^[A-Za-z]+, /, "")}` : longDate(e.date);
}

export function groupByMonth(list: PublicEdition[]): { month: string; items: PublicEdition[] }[] {
  const out: { month: string; items: PublicEdition[] }[] = [];
  for (const e of list) {
    const month = MONTH.format(asUtc(e.date));
    const last = out[out.length - 1];
    if (last && last.month === month) last.items.push(e);
    else out.push({ month, items: [e] });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Showing the stored email HTML on a web page
// ---------------------------------------------------------------------------

/**
 * The stored draft is trusted output of our own renderer, which escapes every
 * piece of source text. It is still placed on the same site that admins sign
 * in to, so before it goes on a public page it must also pass this allowlist.
 * Anything outside the small set of tags and attributes the renderer uses means
 * the edition is not shown at all.
 */
const ALLOWED_TAGS = new Set([
  "table", "tbody", "tr", "td", "th", "div", "span", "a", "strong", "b", "em", "i",
  "h2", "h3", "p", "br", "hr", "ul", "ol", "li",
]);
const ALLOWED_ATTRS = new Set([
  "style", "href", "role", "width", "height", "align", "valign", "bgcolor",
  "cellpadding", "cellspacing", "border", "colspan", "rowspan", "title", "lang",
]);
const SAFE_HREF = /^(https?:\/\/|mailto:)/i;
const UNSAFE_STYLE = /url\s*\(|expression\s*\(|@import|behavior\s*:|javascript:|[<>]/i;

export type WebHtmlResult = { ok: true; html: string } | { ok: false; reason: string };

/** Returns the edition's body, adjusted for a web page, or says why it can't be shown. */
export function webHtml(rendered: string): WebHtmlResult {
  const bodyMatch = rendered.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  const body = (bodyMatch ? bodyMatch[1] : rendered).trim();
  if (!body) return { ok: false, reason: "empty" };
  if (/<!--|<!\[|<\?/.test(body)) return { ok: false, reason: "comment_or_directive" };

  const tag = /<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let checked = 0;
  for (const m of body.matchAll(tag)) {
    checked += 1;
    const name = m[2].toLowerCase();
    if (!ALLOWED_TAGS.has(name)) return { ok: false, reason: `tag:${name}` };
    const attrText = m[3].replace(/\/\s*$/, "");
    if (m[1] && attrText.trim()) return { ok: false, reason: `closing_tag_attrs:${name}` };
    const attr = /\s+([a-zA-Z][a-zA-Z0-9-]*)\s*=\s*"([^"]*)"/g;
    const leftover = attrText.replace(attr, "").trim();
    if (leftover) return { ok: false, reason: `attr_syntax:${name}` };
    for (const a of attrText.matchAll(attr)) {
      const key = a[1].toLowerCase();
      const value = a[2];
      if (!ALLOWED_ATTRS.has(key)) return { ok: false, reason: `attr:${key}` };
      if (key === "href" && !SAFE_HREF.test(value.trim())) return { ok: false, reason: "href_scheme" };
      if (key === "style" && UNSAFE_STYLE.test(value)) return { ok: false, reason: "style" };
    }
  }
  // Every "<" must belong to a tag checked above; a stray one means the
  // pattern skipped something it did not understand.
  const opens = (body.match(/</g) ?? []).length;
  if (opens !== checked) return { ok: false, reason: "unparsed_markup" };

  const html = body
    // The email asks for 'Work Sans' by name; the app ships it under a
    // generated name exposed as a CSS variable. Editions stored before the
    // December 2026 style guide ask for 'Montserrat' in their headings.
    .replace(/'Work Sans',/g, "var(--font-work-sans-text),'Work Sans',")
    .replace(/'Montserrat',/g, "var(--font-montserrat),'Montserrat',")
    // Open links in a new tab so they also work inside an embedded frame.
    .replace(/<a\s/g, '<a target="_blank" rel="noopener noreferrer" ');
  return { ok: true, html };
}
