/**
 * Special notes: a message assigned to one date, shown at the top of
 * that date's update. Pure logic and in-memory stores; no network, no
 * database.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildComposition, type SourceRecord } from "@/lib/daybook/build";
import { cleanNote, editionForDate, isIsoDate, noteDateProblem, todayInEt } from "@/lib/daybook/note";
import {
  NoteDateTaken,
  deleteNote,
  noteForRun,
  saveNote,
  type NoteFields,
  type NoteStore,
} from "@/lib/daybook/note-admin";
import { renderEmailHtml, renderNoteBlock, renderNotePreviewHtml } from "@/lib/daybook/render";
import { validateDraft } from "@/lib/daybook/validation";
import { SOURCE_KEYS, type SourceKey, type SpecialNote } from "@/lib/daybook/types";

const SAMPLE = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "fixtures/daybook-source-payloads.json"), "utf8"),
) as Record<SourceKey, { items: Record<string, unknown>[] }>;

function sources() {
  const out: Partial<Record<SourceKey, SourceRecord>> = {};
  for (const key of SOURCE_KEYS) out[key] = { ok: true, payload: SAMPLE[key] };
  return out;
}

const MONDAY = "2026-12-28";
const NOTE: SpecialNote = {
  headline: "Year-end drive",
  body: "We run this on **small gifts**.\nEvery bit helps.\n\nRead [the plan](https://example.org/plan) or see https://example.org/give.",
  button_label: "Donate",
  button_url: "https://example.org/donate?x=1&y=2",
};

function build(note: SpecialNote | null, edition: "daybook" | "weekly" = "daybook") {
  return buildComposition({ publication_date: MONDAY, edition, sources: sources(), note });
}

function validate(built: ReturnType<typeof buildComposition>, html = renderEmailHtml(built.composition), noteProblem?: string) {
  return validateDraft({
    composition: built.composition,
    html,
    subject: built.composition.subject,
    archiveUrlResolves: true,
    movementCalendarSourceCount: SAMPLE.mip_calendar.items.length,
    sections: built.sections,
    noteProblem,
  });
}

const check = (report: ReturnType<typeof validate>, name: string) => report.checks.find((c) => c.name === name);

describe("cleanNote", () => {
  it("trims the fields and turns blanks into nothing", () => {
    const r = cleanNote({ headline: "  ", body: "  Hello\r\nthere  ", button_label: "", button_url: null });
    expect(r).toEqual({ ok: true, note: { headline: null, body: "Hello\nthere", button_label: null, button_url: null } });
  });

  it("needs a message", () => {
    expect(cleanNote({ headline: "Hi", body: "   " })).toMatchObject({ ok: false });
  });

  it("needs both halves of a button, and a real web address", () => {
    expect(cleanNote({ body: "x", button_label: "Donate" })).toMatchObject({ ok: false });
    expect(cleanNote({ body: "x", button_url: "https://example.org" })).toMatchObject({ ok: false });
    expect(cleanNote({ body: "x", button_label: "Go", button_url: "example.org/give" })).toMatchObject({ ok: false });
    expect(cleanNote({ body: "x", button_label: "Go", button_url: "javascript:alert(1)" })).toMatchObject({ ok: false });
    expect(cleanNote({ body: "x", button_label: "Go", button_url: "https://example.org/give" })).toMatchObject({ ok: true });
  });

  it("rejects a link in the message that would not work", () => {
    expect(cleanNote({ body: "See [the page](example.org)." })).toMatchObject({ ok: false });
    expect(cleanNote({ body: "See [the page](javascript:alert(1))." })).toMatchObject({ ok: false });
    expect(cleanNote({ body: "See [the page](https://example.org) or [write us](mailto:info@example.org)." })).toMatchObject({ ok: true });
  });

  it("enforces the length limits", () => {
    expect(cleanNote({ body: "x".repeat(3001) })).toMatchObject({ ok: false });
    expect(cleanNote({ body: "x", headline: "h".repeat(121) })).toMatchObject({ ok: false });
    expect(cleanNote({ body: "x", headline: "two\nlines" })).toMatchObject({ ok: false });
  });
});

describe("which date a note can have", () => {
  it("knows what goes out each day", () => {
    expect(editionForDate("2026-12-28")).toBe("daybook"); // Monday
    expect(editionForDate("2027-01-01")).toBe("daybook"); // Friday
    expect(editionForDate("2027-01-02")).toBeNull();      // Saturday
    expect(editionForDate("2027-01-03")).toBe("weekly");  // Sunday
  });

  it("accepts only real dates", () => {
    expect(isIsoDate("2027-02-28")).toBe(true);
    expect(isIsoDate("2027-02-30")).toBe(false);
    expect(isIsoDate("12/30/2026")).toBe(false);
  });

  it("refuses past dates and Saturdays, allows today", () => {
    const today = "2026-12-29";
    expect(noteDateProblem("2026-12-28", today)).toMatch(/passed/);
    expect(noteDateProblem("2027-01-02", today)).toMatch(/Saturday/);
    expect(noteDateProblem("", today)).toMatch(/Pick a date/);
    expect(noteDateProblem(today, today)).toBeNull();
    expect(noteDateProblem("2027-01-03", today)).toBeNull();
  });

  it("takes today's date from Washington, not UTC", () => {
    // 03:30 UTC on Dec 30 is still 10:30 PM on Dec 29 in Washington.
    expect(todayInEt(new Date("2026-12-30T03:30:00Z"))).toBe("2026-12-29");
  });
});

describe("the note in the email", () => {
  it("is the first thing in the email, above the weather", () => {
    const html = renderEmailHtml(build(NOTE).composition);
    const block = renderNoteBlock(NOTE);
    expect(html).toContain(block);
    expect(html.indexOf(block)).toBeLessThan(html.indexOf("<h2"));
    expect(html.indexOf("Year-end drive")).toBeLessThan(html.indexOf(">Weather<"));
  });

  it("leads the Weekly Planner too", () => {
    const html = renderEmailHtml(build(NOTE, "weekly").composition);
    expect(html.indexOf(renderNoteBlock(NOTE))).toBeLessThan(html.indexOf("<h2"));
  });

  it("leaves the email exactly as it was when there is no note", () => {
    const without = renderEmailHtml(build(null).composition);
    const withNote = renderEmailHtml(build(NOTE).composition);
    expect(without).not.toContain("Year-end drive");
    expect(withNote.replace(renderNoteBlock(NOTE), "")).toBe(without);
  });

  it("renders paragraphs, line breaks, bold, links and the button", () => {
    const block = renderNoteBlock(NOTE);
    expect(block).toContain("<strong>small gifts</strong>");
    expect(block).toContain("small gifts</strong>.<br>Every bit helps.");
    expect(block.match(/<div style="margin:/g)).toHaveLength(2);
    expect(block).toMatch(/<a href="https:\/\/example\.org\/plan"[^>]*>the plan<\/a>/);
    // A bare address is linked, without the sentence's full stop.
    expect(block).toMatch(/<a href="https:\/\/example\.org\/give"[^>]*>https:\/\/example\.org\/give<\/a>\./);
    expect(block).toMatch(/<a href="https:\/\/example\.org\/donate\?x=1&amp;y=2"[^>]*>Donate<\/a>/);
  });

  it("escapes anything that looks like markup", () => {
    const block = renderNoteBlock({
      headline: "<script>alert(1)</script>",
      body: 'A <b>tag</b> & an "attribute" <img src=x onerror=alert(1)>',
    });
    expect(block).not.toMatch(/<script|<img|<b>/);
    expect(block).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(block).toContain("&lt;b&gt;tag&lt;/b&gt; &amp; an &quot;attribute&quot;");
  });

  it("shows no button and no headline when they are not set", () => {
    const block = renderNoteBlock({ body: "Just a line." });
    expect(block).not.toContain("<a ");
    expect(block).not.toContain("font-size:18px");
    expect(renderNotePreviewHtml({ body: "Just a line." })).toContain("Just a line.");
  });
});

describe("the note in the draft checks", () => {
  it("records that there was no note", () => {
    const report = validate(build(null));
    expect(report.passed).toBe(true);
    expect(check(report, "special_note")).toMatchObject({ ok: true, detail: "none for this date" });
  });

  it("passes and names the note when it is in place", () => {
    const report = validate(build(NOTE));
    expect(report.passed).toBe(true);
    expect(check(report, "special_note")).toMatchObject({ ok: true, detail: "included: Year-end drive" });
  });

  it("does not count the note as briefing content", () => {
    const empty: Partial<Record<SourceKey, SourceRecord>> = {};
    for (const key of SOURCE_KEYS) empty[key] = { ok: true, payload: { items: [] } };
    const built = buildComposition({ publication_date: MONDAY, edition: "daybook", sources: empty, note: NOTE });
    const report = validateDraft({
      composition: built.composition,
      html: renderEmailHtml(built.composition),
      subject: built.composition.subject,
      archiveUrlResolves: true,
      movementCalendarSourceCount: 0,
      sections: built.sections,
    });
    expect(check(report, "has_content")?.ok).toBe(false);
  });

  it("blocks when the note is missing from the email or not at the top", () => {
    const built = build(NOTE);
    const html = renderEmailHtml(built.composition);
    const block = renderNoteBlock(NOTE);
    const missing = validate(built, html.replace(block, ""));
    expect(missing.passed).toBe(false);
    expect(check(missing, "special_note")?.ok).toBe(false);

    const moved = html.replace(block, "").replace("</td></tr></table></td></tr></table></body>", `${block}</td></tr></table></td></tr></table></body>`);
    expect(moved).toContain(block);
    expect(check(validate(built, moved), "special_note")).toMatchObject({ ok: false, detail: "the note is in the email but not at the top" });
  });

  it("blocks when a note for the date could not be used", () => {
    const report = validate(build(null), undefined, "could not read daybook_notes: timeout");
    expect(report.passed).toBe(false);
    expect(check(report, "special_note")).toMatchObject({ ok: false, detail: "could not read daybook_notes: timeout" });
  });

  it("lets a person write words the placeholder scan would trip on", () => {
    const note: SpecialNote = { headline: "Para todo el mundo", body: "TODO: nothing. The date is undefined, as is NaN." };
    const report = validate(build(note));
    expect(report.passed).toBe(true);
    // The scan still covers everything outside the note.
    const built = build(note);
    const leaked = validate(built, renderEmailHtml(built.composition).replace("Movement Calendar", "Movement Calendar undefined"));
    expect(leaked.passed).toBe(false);
  });
});

describe("noteForRun", () => {
  it("uses the row it is given, and nothing when there is none", () => {
    expect(noteForRun(MONDAY, null, null)).toEqual({ note: null });
    expect(noteForRun(MONDAY, { headline: null, body: " Hello ", button_label: null, button_url: null }, null).note)
      .toMatchObject({ body: "Hello" });
  });

  it("reports a problem instead of dropping a note it cannot use", () => {
    expect(noteForRun(MONDAY, null, "connection reset").problem).toMatch(/could not read daybook_notes/);
    const bad = noteForRun(MONDAY, { body: "x", button_label: "Go", button_url: "nope" }, null);
    expect(bad.note).toBeNull();
    expect(bad.problem).toMatch(/failed its checks/);
  });
});

/** In-memory daybook_notes with the one-note-per-date rule, plus a list of dates already sent. */
function fakeStore(sentDates: string[] = []) {
  const notes = new Map<string, NoteFields>();
  let seq = 0;
  const store: NoteStore = {
    sentOn: async (date) => sentDates.includes(date),
    get: async (id) => (notes.has(id) ? { id, publication_date: notes.get(id)!.publication_date } : null),
    insert: async (fields) => {
      if ([...notes.values()].some((n) => n.publication_date === fields.publication_date)) throw new NoteDateTaken();
      const id = `note-${++seq}`;
      notes.set(id, fields);
      return { id };
    },
    update: async (id, fields) => {
      if ([...notes.entries()].some(([k, n]) => k !== id && n.publication_date === fields.publication_date)) throw new NoteDateTaken();
      notes.set(id, fields);
    },
    remove: async (id) => { notes.delete(id); },
  };
  return { store, notes, sentDates };
}

describe("saving and deleting notes", () => {
  const TODAY = "2026-12-29";
  const input = (publication_date: string, body = "Hello") => ({ publication_date, body, headline: "", button_label: "", button_url: "" });

  it("saves a note for a coming date", async () => {
    const db = fakeStore();
    const r = await saveNote(db.store, input("2026-12-30"), TODAY);
    expect(r).toEqual({ ok: true, data: { id: "note-1", publication_date: "2026-12-30", created: true } });
    expect(db.notes.get("note-1")).toMatchObject({ publication_date: "2026-12-30", body: "Hello" });
  });

  it("allows one note per date", async () => {
    const db = fakeStore();
    await saveNote(db.store, input("2026-12-30"), TODAY);
    const second = await saveNote(db.store, input("2026-12-30", "Another"), TODAY);
    expect(second).toMatchObject({ ok: false, code: "conflict" });
    expect(db.notes.size).toBe(1);
  });

  it("refuses a past date, a Saturday, and an empty message", async () => {
    const db = fakeStore();
    expect(await saveNote(db.store, input("2026-12-28"), TODAY)).toMatchObject({ ok: false, code: "validation" });
    expect(await saveNote(db.store, input("2027-01-02"), TODAY)).toMatchObject({ ok: false, code: "validation" });
    expect(await saveNote(db.store, input("2026-12-30", "  "), TODAY)).toMatchObject({ ok: false, code: "validation" });
    expect(db.notes.size).toBe(0);
  });

  it("refuses a date whose update has already gone out", async () => {
    const db = fakeStore([TODAY]);
    expect(await saveNote(db.store, input(TODAY), TODAY)).toMatchObject({ ok: false, code: "conflict" });
    expect(db.notes.size).toBe(0);
  });

  it("edits a note, and can move it to a free date", async () => {
    const db = fakeStore();
    await saveNote(db.store, input("2026-12-30"), TODAY);
    const r = await saveNote(db.store, { ...input("2026-12-31", "Changed"), id: "note-1" }, TODAY);
    expect(r).toMatchObject({ ok: true, data: { id: "note-1", created: false } });
    expect(db.notes.get("note-1")).toMatchObject({ publication_date: "2026-12-31", body: "Changed" });
    expect(db.notes.size).toBe(1);
  });

  it("will not move a note onto a date that has one", async () => {
    const db = fakeStore();
    await saveNote(db.store, input("2026-12-30"), TODAY);
    await saveNote(db.store, input("2026-12-31"), TODAY);
    const r = await saveNote(db.store, { ...input("2026-12-31"), id: "note-1" }, TODAY);
    expect(r).toMatchObject({ ok: false, code: "conflict" });
    expect(db.notes.get("note-1")?.publication_date).toBe("2026-12-30");
  });

  it("keeps a note that has gone out: no edit, no move, no delete", async () => {
    const db = fakeStore();
    await saveNote(db.store, input(TODAY), TODAY);
    db.sentDates.push(TODAY);
    expect(await saveNote(db.store, { ...input(TODAY, "Rewrite"), id: "note-1" }, TODAY)).toMatchObject({ ok: false, code: "conflict" });
    expect(await saveNote(db.store, { ...input("2026-12-30"), id: "note-1" }, TODAY)).toMatchObject({ ok: false, code: "conflict" });
    expect(await deleteNote(db.store, "note-1")).toMatchObject({ ok: false, code: "conflict" });
    expect(db.notes.get("note-1")).toMatchObject({ publication_date: TODAY, body: "Hello" });
  });

  it("deletes a note that has not gone out", async () => {
    const db = fakeStore();
    await saveNote(db.store, input("2026-12-30"), TODAY);
    expect(await deleteNote(db.store, "note-1")).toEqual({ ok: true, data: { publication_date: "2026-12-30" } });
    expect(await deleteNote(db.store, "note-1")).toMatchObject({ ok: false, code: "not_found" });
  });
});
