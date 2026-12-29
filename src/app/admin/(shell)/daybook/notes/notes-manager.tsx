"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import {
  NOTE_LIMITS,
  cleanNote,
  editionForDate,
  isIsoDate,
  longNoteDate,
  noteDateProblem,
} from "@/lib/daybook/note";
import { renderNotePreviewHtml } from "@/lib/daybook/render";
import { deleteDaybookNote, saveDaybookNote } from "./actions";

export type NoteStatus =
  | "scheduled"     // its date is today or later and nothing has gone out yet
  | "sent"          // that date's update went out with this note
  | "sent_without"  // that date's update went out, but without this note
  | "not_sent"      // the date passed and no update went out
  | "unknown";      // the send records could not be read

export type NoteRow = {
  id: string;
  publication_date: string;
  headline: string;
  body: string;
  button_label: string;
  button_url: string;
  status: NoteStatus;
};

const STATUS: Record<NoteStatus, { label: string; className: string }> = {
  scheduled: { label: "Scheduled", className: "text-blue-700 bg-blue-50" },
  sent: { label: "Sent", className: "text-green-700 bg-green-50" },
  sent_without: { label: "Update went out without it", className: "text-red-700 bg-red-50" },
  not_sent: { label: "Not sent: no update went out that day", className: "text-mip-gray-700 bg-mip-gray-100" },
  unknown: { label: "Past", className: "text-mip-gray-700 bg-mip-gray-100" },
};

type Form = {
  id: string | null;
  publication_date: string;
  headline: string;
  body: string;
  button_label: string;
  button_url: string;
};

const EMPTY: Form = { id: null, publication_date: "", headline: "", body: "", button_label: "", button_url: "" };

/** What goes out on the chosen date, in plain words. */
function dateHint(date: string, today: string): { text: string; bad: boolean } {
  if (!date) return { text: "The Daybook goes out Monday to Friday and the Weekly Planner on Sunday.", bad: false };
  const problem = noteDateProblem(date, today);
  if (problem) return { text: problem, bad: true };
  const edition = editionForDate(date) === "weekly" ? "DC Weekly Planner" : "DC Daybook";
  return { text: `Goes at the top of the ${edition} for ${longNoteDate(date)}.`, bad: false };
}

export function NotesManager({ notes, today }: { notes: NoteRow[]; today: string }) {
  const [form, setForm] = useState<Form>(EMPTY);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const formTop = useRef<HTMLDivElement>(null);

  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setMessage(null);
  };

  const hint = dateHint(form.publication_date, today);
  const checked = useMemo(() => cleanNote(form), [form]);
  const previewHtml = checked.ok ? renderNotePreviewHtml(checked.note) : null;
  const takenBy = notes.find((n) => n.publication_date === form.publication_date && n.id !== form.id);

  const upcoming = notes
    .filter((n) => n.status === "scheduled")
    .sort((a, b) => a.publication_date.localeCompare(b.publication_date));
  const past = notes.filter((n) => n.status !== "scheduled");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    start(async () => {
      const result = await saveDaybookNote(form);
      if (result.ok) {
        setForm(EMPTY);
        setMessage({
          type: "success",
          text: `${result.data.created ? "Note saved" : "Changes saved"} for ${longNoteDate(result.data.publication_date)}.`,
        });
      } else {
        setMessage({ type: "error", text: result.message });
      }
    });
  }

  function edit(n: NoteRow) {
    setForm({
      id: n.id,
      publication_date: n.publication_date,
      headline: n.headline,
      body: n.body,
      button_label: n.button_label,
      button_url: n.button_url,
    });
    setMessage(null);
    formTop.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function remove(n: NoteRow) {
    if (!window.confirm(`Delete the note for ${longNoteDate(n.publication_date)}?`)) return;
    setMessage(null);
    start(async () => {
      const result = await deleteDaybookNote({ id: n.id });
      if (result.ok) {
        if (form.id === n.id) setForm(EMPTY);
        setMessage({ type: "success", text: `Deleted the note for ${longNoteDate(n.publication_date)}.` });
      } else {
        setMessage({ type: "error", text: result.message });
      }
    });
  }

  return (
    <div className="space-y-8">
      <div ref={formTop} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={submit} className="space-y-4 border border-mip-gray-200 rounded-md p-4 bg-white">
          <h2 className="mip-heading text-sm uppercase tracking-wider text-mip-gray-700">
            {form.id ? "Edit note" : "New note"}
          </h2>

          <div>
            <label htmlFor="note-date" className="mip-input-label">Date</label>
            <input
              id="note-date"
              type="date"
              required
              min={today}
              value={form.publication_date}
              onChange={(e) => set({ publication_date: e.target.value })}
              disabled={pending}
              className="mip-input mt-1 max-w-[14rem]"
            />
            <p className={`text-xs mt-1 ${hint.bad ? "text-red-700" : "text-mip-gray-500"}`}>{hint.text}</p>
            {takenBy && (
              <p className="text-xs mt-1 text-red-700">
                There is already a note for this date.{" "}
                <button type="button" className="underline" onClick={() => edit(takenBy)}>
                  Edit it instead
                </button>
                .
              </p>
            )}
          </div>

          <div>
            <label htmlFor="note-headline" className="mip-input-label">Headline (optional)</label>
            <input
              id="note-headline"
              type="text"
              maxLength={NOTE_LIMITS.headline}
              value={form.headline}
              onChange={(e) => set({ headline: e.target.value })}
              disabled={pending}
              className="mip-input mt-1"
            />
          </div>

          <div>
            <label htmlFor="note-body" className="mip-input-label">Message</label>
            <textarea
              id="note-body"
              required
              rows={8}
              maxLength={NOTE_LIMITS.body}
              value={form.body}
              onChange={(e) => set({ body: e.target.value })}
              disabled={pending}
              className="mip-input mt-1"
            />
            <p className="text-xs mt-1 text-mip-gray-500">
              Leave a blank line between paragraphs. Wrap words in **two asterisks** for bold. Write a link
              as [link text](https://example.org). {form.body.length} of {NOTE_LIMITS.body} characters.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="note-button-label" className="mip-input-label">Button text (optional)</label>
              <input
                id="note-button-label"
                type="text"
                maxLength={NOTE_LIMITS.buttonLabel}
                placeholder="Donate"
                value={form.button_label}
                onChange={(e) => set({ button_label: e.target.value })}
                disabled={pending}
                className="mip-input mt-1"
              />
            </div>
            <div>
              <label htmlFor="note-button-url" className="mip-input-label">Button link</label>
              <input
                id="note-button-url"
                type="url"
                placeholder="https://"
                value={form.button_url}
                onChange={(e) => set({ button_url: e.target.value })}
                disabled={pending}
                className="mip-input mt-1"
              />
            </div>
          </div>

          {!checked.ok && form.body.trim().length > 0 && (
            <p className="text-xs text-red-700">{checked.error}</p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pending || !checked.ok || hint.bad || !isIsoDate(form.publication_date) || Boolean(takenBy)}
              className="inline-flex items-center justify-center px-4 py-2 bg-mip-purple text-mip-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:brightness-110"
              style={{ borderRadius: "var(--radius-button)" }}
            >
              {pending ? "Saving…" : form.id ? "Save changes" : "Save note"}
            </button>
            {(form.id || form.body || form.headline || form.publication_date) && (
              <button
                type="button"
                onClick={() => { setForm(EMPTY); setMessage(null); }}
                disabled={pending}
                className="text-sm text-mip-gray-700 hover:underline"
              >
                {form.id ? "Cancel editing" : "Clear"}
              </button>
            )}
            {message && (
              <p role="status" className={`text-sm ${message.type === "success" ? "text-green-700" : "text-red-700"}`}>
                {message.text}
              </p>
            )}
          </div>
        </form>

        <div>
          <h2 className="mip-heading text-sm uppercase tracking-wider text-mip-gray-700 mb-2">
            How it will look
          </h2>
          {previewHtml ? (
            <div className="border border-mip-gray-200 rounded-md overflow-hidden bg-white">
              <iframe
                title="Special note preview"
                srcDoc={previewHtml}
                // No `allow-scripts`: a strict content sandbox, same as the run preview.
                sandbox=""
                className="w-full"
                style={{ height: "340px", border: "0" }}
              />
            </div>
          ) : (
            <div className="border border-dashed border-mip-gray-300 rounded-md p-8 text-center text-sm text-mip-gray-500">
              Start typing a message to see the note as it will appear in the email.
            </div>
          )}
          <p className="text-xs mt-2 text-mip-gray-500">
            The rest of the update follows below the note. Open a run on the Daybook runs page to see
            a whole draft.
          </p>
        </div>
      </div>

      <NoteList
        title="Upcoming"
        empty="No notes are scheduled."
        notes={upcoming}
        pending={pending}
        onEdit={edit}
        onDelete={remove}
      />
      {past.length > 0 && <NoteList title="Past" empty="" notes={past} pending={pending} />}
    </div>
  );
}

function NoteList({
  title,
  empty,
  notes,
  pending,
  onEdit,
  onDelete,
}: {
  title: string;
  empty: string;
  notes: NoteRow[];
  pending: boolean;
  onEdit?: (n: NoteRow) => void;
  onDelete?: (n: NoteRow) => void;
}) {
  return (
    <section>
      <h2 className="mip-heading text-sm uppercase tracking-wider text-mip-gray-700 mb-2">{title}</h2>
      {notes.length === 0 ? (
        <p className="text-sm text-mip-gray-500">{empty}</p>
      ) : (
        <ul className="border border-mip-gray-200 rounded-md divide-y divide-mip-gray-100 bg-white text-sm">
          {notes.map((n) => (
            <li key={n.id} className="px-3 py-3 flex flex-col gap-2 md:flex-row md:items-start md:gap-4">
              <div className="md:w-56 md:shrink-0">
                <div className="font-medium">{longNoteDate(n.publication_date)}</div>
                <div className="text-xs text-mip-gray-500">
                  {editionForDate(n.publication_date) === "weekly" ? "Weekly Planner" : "Daybook"}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                {n.headline && <div className="font-medium">{n.headline}</div>}
                <div className="text-mip-gray-700 line-clamp-2">{n.body.replace(/\s+/g, " ")}</div>
                {n.button_label && (
                  <div className="text-xs text-mip-gray-500 mt-1 break-all">
                    Button: {n.button_label} → {n.button_url}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3 md:shrink-0">
                <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS[n.status].className}`}>
                  {STATUS[n.status].label}
                </span>
                {onEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEdit(n)}
                      disabled={pending}
                      className="text-mip-purple hover:underline text-xs"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete?.(n)}
                      disabled={pending}
                      className="text-red-700 hover:underline text-xs"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
