import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayInEt } from "@/lib/daybook/note";
import { NotesManager, type NoteRow, type NoteStatus } from "./notes-manager";

export const dynamic = "force-dynamic";

/**
 * Special notes: a message assigned to one date, shown at the top of
 * that date's Daybook (or Weekly Planner on a Sunday). The compose step
 * looks the note up by publication date, so it goes out once, on its
 * day, and never again.
 */
export default async function DaybookNotesPage() {
  await requireAdmin();
  const supabase = createAdminClient();
  const today = todayInEt();

  const { data: notes, error } = await supabase
    .from("daybook_notes")
    .select("id, publication_date, headline, body, button_label, button_url, updated_at")
    .order("publication_date", { ascending: false })
    .limit(200);

  if (error) {
    return (
      <div className="p-6">
        <h1 className="mip-heading text-xl mb-4">Special notes</h1>
        <p className="text-red-600">DB error: {error.message}</p>
      </div>
    );
  }

  // What actually happened on each note's date: was an update sent, and
  // did the sent email carry the note?
  const dates = (notes ?? []).map((n) => n.publication_date as string);
  const sentWithNote = new Map<string, boolean>();
  let statusKnown = true;
  if (dates.length > 0) {
    const { data: sends, error: sendErr } = await supabase
      .from("daybook_sends")
      .select("publication_date, run_id")
      .in("publication_date", dates);
    if (sendErr) statusKnown = false;
    const runIds = (sends ?? []).map((s) => s.run_id as string);
    const noteByRun = new Map<string, boolean>();
    if (runIds.length > 0) {
      const { data: drafts, error: draftErr } = await supabase
        .from("daybook_drafts")
        .select("run_id, note:composed_json->note")
        .in("run_id", runIds);
      if (draftErr) statusKnown = false;
      for (const d of drafts ?? []) noteByRun.set(d.run_id as string, Boolean(d.note));
    }
    for (const s of sends ?? []) {
      const date = s.publication_date as string;
      sentWithNote.set(date, (sentWithNote.get(date) ?? false) || (noteByRun.get(s.run_id as string) ?? false));
    }
  }

  const rows: NoteRow[] = (notes ?? []).map((n) => {
    const date = n.publication_date as string;
    let status: NoteStatus;
    if (!statusKnown) status = date >= today ? "scheduled" : "unknown";
    else if (sentWithNote.has(date)) status = sentWithNote.get(date) ? "sent" : "sent_without";
    else status = date >= today ? "scheduled" : "not_sent";
    return {
      id: n.id as string,
      publication_date: date,
      headline: (n.headline as string | null) ?? "",
      body: n.body as string,
      button_label: (n.button_label as string | null) ?? "",
      button_url: (n.button_url as string | null) ?? "",
      status,
    };
  });

  return (
    <div className="p-6">
      <div className="mb-4">
        <Link href="/admin/daybook" className="text-xs text-mip-gray-500 hover:underline">
          ← Daybook runs
        </Link>
      </div>
      <div className="mb-5">
        <h1 className="mip-heading text-xl">Special notes</h1>
        <p className="text-sm text-mip-gray-700 mt-1 max-w-2xl">
          Write a message and pick the date it belongs to. It appears at the very top of that
          day&apos;s update, above the weather, and only on that day. Each date gets one note.
        </p>
      </div>
      <NotesManager notes={rows} today={today} />
    </div>
  );
}
