"use server";

import { adminAction, AdminActionError, type AdminActionContext } from "@/lib/admin/action";
import { todayInEt } from "@/lib/daybook/note";
import {
  NoteDateTaken,
  deleteNote,
  saveNote,
  type NoteFields,
  type NoteStore,
  type SavedNote,
} from "@/lib/daybook/note-admin";

export type SaveNoteArgs = {
  /** Set when editing an existing note; omitted for a new one. */
  id?: string | null;
  publication_date: string;
  headline: string;
  body: string;
  button_label: string;
  button_url: string;
};

const PATHS = ["/admin/daybook/notes", "/admin/daybook"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNIQUE_VIOLATION = "23505";

/** The note rules (src/lib/daybook/note-admin.ts) on top of Supabase. */
function supabaseNoteStore({ supabase, admin }: AdminActionContext): NoteStore {
  const columns = (f: NoteFields) => ({
    publication_date: f.publication_date,
    headline: f.headline ?? null,
    body: f.body,
    button_label: f.button_label ?? null,
    button_url: f.button_url ?? null,
    updated_by: admin.id,
    updated_at: new Date().toISOString(),
  });
  return {
    sentOn: async (date) => {
      const { data, error } = await supabase.from("daybook_sends").select("id").eq("publication_date", date).limit(1);
      if (error) throw new Error(error.message);
      return (data ?? []).length > 0;
    },
    get: async (id) => {
      if (!UUID.test(id)) return null;
      const { data, error } = await supabase
        .from("daybook_notes")
        .select("id, publication_date")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { id: data.id as string, publication_date: data.publication_date as string } : null;
    },
    insert: async (fields) => {
      const { data, error } = await supabase
        .from("daybook_notes")
        .insert({ ...columns(fields), created_by: admin.id })
        .select("id")
        .single();
      if (error?.code === UNIQUE_VIOLATION) throw new NoteDateTaken();
      if (error || !data) throw new Error(error?.message ?? "insert returned no row");
      return { id: data.id as string };
    },
    update: async (id, fields) => {
      const { data, error } = await supabase
        .from("daybook_notes")
        .update(columns(fields))
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (error?.code === UNIQUE_VIOLATION) throw new NoteDateTaken();
      if (error || !data) throw new Error(error?.message ?? "update matched no row");
    },
    remove: async (id) => {
      const { error } = await supabase.from("daybook_notes").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
  };
}

const save = adminAction<SaveNoteArgs, SavedNote>(
  async (ctx, args) => {
    const result = await saveNote(supabaseNoteStore(ctx), args, todayInEt());
    if (!result.ok) throw new AdminActionError(result.code, result.message);
    return result.data;
  },
  {
    name: "saveDaybookNote",
    revalidate: PATHS,
    audit: (result, args) => ({
      action: result.created ? "daybook_note.create" : "daybook_note.update",
      entityType: "daybook_note",
      entityId: result.id,
      diff: { publication_date: result.publication_date, headline: args.headline || null },
    }),
  },
);

const remove = adminAction<{ id: string }, { publication_date: string }>(
  async (ctx, { id }) => {
    const result = await deleteNote(supabaseNoteStore(ctx), String(id));
    if (!result.ok) throw new AdminActionError(result.code, result.message);
    return result.data;
  },
  {
    name: "deleteDaybookNote",
    revalidate: PATHS,
    audit: (result, { id }) => ({
      action: "daybook_note.delete",
      entityType: "daybook_note",
      entityId: id,
      diff: { publication_date: result.publication_date },
    }),
  },
);

// A "use server" file may only export async functions, so the wrapped
// actions are re-exported through these.
export async function saveDaybookNote(args: SaveNoteArgs) {
  return save(args);
}

export async function deleteDaybookNote(args: { id: string }) {
  return remove(args);
}
