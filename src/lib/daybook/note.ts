/**
 * Special notes: a message an admin assigns to one publication date, shown
 * at the very top of that date's update (see daybook_notes, migration 0302).
 *
 * This file holds the rules shared by the admin form and the compose
 * route, so a note that the form accepts is a note the composer accepts.
 * No database or Next.js imports: it is also loaded in the browser for
 * the form's hints.
 */

import { SpecialNote, type DaybookEdition } from "./types";

export const NOTE_LIMITS = { headline: 120, body: 3000, buttonLabel: 40 } as const;

export type NoteInput = {
  headline?: string | null;
  body?: string | null;
  button_label?: string | null;
  button_url?: string | null;
};

export type NoteResult = { ok: true; note: SpecialNote } | { ok: false; error: string };

const blank = (v: string | null | undefined): string | null => {
  const t = (v ?? "").replace(/\r\n?/g, "\n").trim();
  return t.length > 0 ? t : null;
};

function isWebUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value) || /\s/.test(value)) return false;
  try {
    return new URL(value).hostname.includes(".");
  } catch {
    return false;
  }
}

/** A markdown-style link whose target the renderer would not turn into a link. */
const LINK = /\[([^\]\n]+)\]\(([^)\n]*)\)/g;

/**
 * Tidy and check a note. Used when an admin saves one, and again when the
 * composer reads it back, so a row edited outside the form is still
 * checked before it reaches an email.
 */
export function cleanNote(input: NoteInput): NoteResult {
  const headline = blank(input.headline);
  const body = blank(input.body);
  const button_label = blank(input.button_label);
  const button_url = blank(input.button_url);

  if (!body) return { ok: false, error: "Write a message for the note." };
  if (body.length > NOTE_LIMITS.body) {
    return { ok: false, error: `The message is ${body.length} characters; the limit is ${NOTE_LIMITS.body}.` };
  }
  if (headline && headline.includes("\n")) {
    return { ok: false, error: "The headline has to fit on one line." };
  }
  if (headline && headline.length > NOTE_LIMITS.headline) {
    return { ok: false, error: `The headline is ${headline.length} characters; the limit is ${NOTE_LIMITS.headline}.` };
  }
  if (Boolean(button_label) !== Boolean(button_url)) {
    return { ok: false, error: "A button needs both its text and its link. Fill in both, or leave both empty." };
  }
  if (button_label && button_label.length > NOTE_LIMITS.buttonLabel) {
    return { ok: false, error: `The button text is ${button_label.length} characters; the limit is ${NOTE_LIMITS.buttonLabel}.` };
  }
  if (button_url && !isWebUrl(button_url)) {
    return { ok: false, error: "The button link has to be a full web address starting with https://" };
  }
  for (const m of body.matchAll(LINK)) {
    const target = m[2].trim();
    if (!isWebUrl(target) && !/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(target)) {
      return {
        ok: false,
        error: `The link "${m[1]}" needs a full web address starting with https:// (it has "${target}").`,
      };
    }
  }

  const parsed = SpecialNote.safeParse({ headline, body, button_label, button_url });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `${issue?.path.join(".") || "note"}: ${issue?.message ?? "invalid"}` };
  }
  return { ok: true, note: parsed.data };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date in YYYY-MM-DD form ("2027-02-30" is not). */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Which update goes out on a date: the Daybook Monday to Friday, the
 * Weekly Planner on Sunday, nothing on Saturday.
 */
export function editionForDate(isoDate: string): DaybookEdition | null {
  if (!isIsoDate(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (weekday === 6) return null;
  return weekday === 0 ? "weekly" : "daybook";
}

/** Today's calendar date in Washington, as YYYY-MM-DD. */
export function todayInEt(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** "Wednesday, December 30, 2026" for an ISO date. */
export function longNoteDate(isoDate: string): string {
  if (!isIsoDate(isoDate)) return isoDate;
  return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Why a note cannot be assigned to this date, or null if it can. */
export function noteDateProblem(isoDate: string, today: string): string | null {
  if (!isIsoDate(isoDate)) return "Pick a date for the note.";
  if (isoDate < today) return "That date has passed. Pick today or a later date.";
  if (editionForDate(isoDate) === null) {
    return "Nothing is published on Saturdays. Pick a weekday (Daybook) or a Sunday (Weekly Planner).";
  }
  return null;
}

/** A short label for a note in lists and check details. */
export function noteLabel(note: { headline?: string | null; body: string }): string {
  const text = (note.headline || note.body).replace(/\s+/g, " ").trim();
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}
