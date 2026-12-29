/**
 * Saving and deleting special notes: the rules, kept apart from the
 * database so they can be tested with an in-memory store (the same
 * arrangement as send.ts). The admin page's server actions supply a
 * store backed by Supabase.
 *
 * Rules:
 *   - one note per publication date;
 *   - the date is today or later, and a day something is published;
 *   - once that date's update has gone out, its note is a record: it
 *     cannot be added, changed, moved or deleted.
 */

import { cleanNote, isIsoDate, longNoteDate, noteDateProblem, type NoteInput } from "./note";
import type { SpecialNote } from "./types";

export type NoteErrorCode = "validation" | "not_found" | "conflict" | "internal";

export type NoteAdminResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: NoteErrorCode; message: string };

export type NoteFields = SpecialNote & { publication_date: string };

/** Thrown by a store when the date already has a note (UNIQUE violation). */
export class NoteDateTaken extends Error {}

export interface NoteStore {
  /** True once any update for this date has been sent to subscribers. */
  sentOn(date: string): Promise<boolean>;
  get(id: string): Promise<{ id: string; publication_date: string } | null>;
  /** Throws NoteDateTaken if the date already has a note. */
  insert(fields: NoteFields): Promise<{ id: string }>;
  /** Throws NoteDateTaken if another note already has the date. */
  update(id: string, fields: NoteFields): Promise<void>;
  remove(id: string): Promise<void>;
}

export type SaveNoteInput = NoteInput & { id?: string | null; publication_date: string };
export type SavedNote = { id: string; publication_date: string; created: boolean };

const fail = (code: NoteErrorCode, message: string) => ({ ok: false as const, code, message });

export async function saveNote(
  store: NoteStore,
  input: SaveNoteInput,
  today: string,
): Promise<NoteAdminResult<SavedNote>> {
  const date = String(input.publication_date ?? "").trim();
  const dateProblem = noteDateProblem(date, today);
  if (dateProblem) return fail("validation", dateProblem);

  const cleaned = cleanNote(input);
  if (!cleaned.ok) return fail("validation", cleaned.error);

  try {
    if (await store.sentOn(date)) {
      return fail("conflict", `The update for ${longNoteDate(date)} has already gone out, so a note can't be added to it.`);
    }
    const fields: NoteFields = { ...cleaned.note, publication_date: date };

    if (input.id) {
      const existing = await store.get(input.id);
      if (!existing) return fail("not_found", "That note no longer exists.");
      if (existing.publication_date !== date && (await store.sentOn(existing.publication_date))) {
        return fail("conflict", "That note has already gone out, so it can't be moved to another date.");
      }
      await store.update(input.id, fields);
      return { ok: true, data: { id: input.id, publication_date: date, created: false } };
    }

    const { id } = await store.insert(fields);
    return { ok: true, data: { id, publication_date: date, created: true } };
  } catch (e) {
    if (e instanceof NoteDateTaken) {
      return fail("conflict", `There is already a note for ${longNoteDate(date)}. Edit that one instead; each date gets one note.`);
    }
    return fail("internal", "The note was not saved. Try again.");
  }
}

export async function deleteNote(
  store: NoteStore,
  id: string,
): Promise<NoteAdminResult<{ publication_date: string }>> {
  try {
    const existing = await store.get(id);
    if (!existing) return fail("not_found", "That note no longer exists.");
    const date = existing.publication_date;
    if (isIsoDate(date) && (await store.sentOn(date))) {
      return fail("conflict", "That note has already gone out. It stays here as a record.");
    }
    await store.remove(id);
    return { ok: true, data: { publication_date: date } };
  } catch {
    return fail("internal", "The note was not deleted. Try again.");
  }
}

/**
 * The note to put at the top of a run. `row` is whatever the database
 * holds for the run's exact publication date (null if nothing), and
 * `readError` is set if that lookup failed. A note that exists but
 * cannot be used is reported as a problem, which blocks the run.
 */
export function noteForRun(
  publicationDate: string,
  row: NoteInput | null,
  readError: string | null,
): { note: SpecialNote | null; problem?: string } {
  if (readError) return { note: null, problem: `could not read daybook_notes: ${readError.slice(0, 200)}` };
  if (!row) return { note: null };
  const cleaned = cleanNote(row);
  if (cleaned.ok) return { note: cleaned.note };
  return { note: null, problem: `the note for ${publicationDate} failed its checks: ${cleaned.error}` };
}
