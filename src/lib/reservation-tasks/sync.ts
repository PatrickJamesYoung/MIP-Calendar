import { createAdminClient } from "@/lib/supabase/admin";
import { macroGateway, type TaskGateway } from "./macro";
import { planTasks, type Kind, type PlannedTask, type ReservationFacts, type Step } from "./plan";

/**
 * Keeps Macro tasks in line with gear and space requests.
 *
 * Every trigger (new request, status change, date edit, "Mark done", the
 * 15-minute cron) calls the same function, which compares the reservation
 * with what was last written to Macro and sends only the difference. A
 * failed write is stored on the row and retried by the cron.
 *
 * Completion is one-way: once a step is done here it stays done, and a task
 * finished in Macro is never reopened or cancelled from here.
 */
export interface TaskRow {
  id: string;
  step: Step;
  title: string;
  start_date: string;
  due_date: string;
  macro_task_id: string | null;
  synced_state: "open" | "completed" | "canceled" | null;
  completed_at: string | null;
  completed_by: string | null;
  claimed_at: string | null;
  attempts: number;
  last_error: string | null;
}

export interface TaskStore {
  loadReservation(kind: Kind, id: string): Promise<ReservationFacts | null>;
  loadRows(kind: Kind, id: string): Promise<TaskRow[]>;
  addRows(kind: Kind, id: string, tasks: PlannedTask[]): Promise<void>;
  /** True when this caller won the right to create the task in Macro. */
  claim(rowId: string): Promise<boolean>;
  patch(rowId: string, patch: Partial<TaskRow>): Promise<void>;
}

export interface SyncResult {
  written: number;
  errors: string[];
}

const DAY_MS = 86_400_000;
const CLAIM_MS = 2 * 60_000;
/** About 5 hours of 15-minute retries; "Mark done" or an edit tries again. */
export const MAX_ATTEMPTS = 20;
const NOT_CONFIGURED = "MACRO_API_KEY is not configured";

const column = (kind: Kind) => (kind === "gear" ? "gear_reservation_id" : "spaces_reservation_id");

export async function syncTasks(
  kind: Kind,
  reservationId: string,
  opts: { actor?: string | null; background?: boolean; store?: TaskStore; gateway?: TaskGateway | null } = {}
): Promise<SyncResult> {
  const store = opts.store ?? supabaseStore();
  const gateway = opts.gateway === undefined ? macroGateway() : opts.gateway;
  const result: SyncResult = { written: 0, errors: [] };

  const reservation = await store.loadReservation(kind, reservationId);
  if (!reservation) return result;
  const planned = planTasks(reservation);

  let rows = await store.loadRows(kind, reservationId);
  if (rows.length < planned.length) {
    // Editing a long-finished reservation shouldn't create new work.
    if (rows.length === 0 && Date.parse(reservation.endsAt) < Date.now() - DAY_MS) return result;
    await store.addRows(kind, reservationId, planned.filter((p) => !rows.some((r) => r.step === p.step)));
    rows = await store.loadRows(kind, reservationId);
  }

  await Promise.all(
    planned.map(async (plan) => {
      const row = rows.find((r) => r.step === plan.step);
      if (!row) return;
      if (opts.background && row.attempts >= MAX_ATTEMPTS) return;
      try {
        if (await syncOne(plan, row, store, gateway, opts.actor ?? null)) result.written++;
      } catch (e) {
        const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
        result.errors.push(`${plan.step}: ${message}`);
        await store.patch(row.id, {
          last_error: message,
          // A missing key is a setup gap, not a failing task: keep retrying.
          attempts: message === NOT_CONFIGURED ? row.attempts : row.attempts + 1,
        });
      }
    })
  );
  return result;
}

async function syncOne(
  plan: PlannedTask,
  row: TaskRow,
  store: TaskStore,
  gateway: TaskGateway | null,
  actor: string | null
): Promise<boolean> {
  const want = row.completed_at ? "completed" : plan.state;
  if (want === "completed" && !row.completed_at) {
    await store.patch(row.id, {
      completed_at: new Date().toISOString(),
      completed_by: actor ?? "portal",
    });
  }

  if (!row.macro_task_id) {
    if (want !== "open") {
      // Finished before a task existed, so there is nothing to put in Macro.
      // If a create may have gone through, look for it below instead.
      if (!row.claimed_at) {
        if (row.synced_state !== want) await store.patch(row.id, { synced_state: want, last_error: null });
        return false;
      }
    }
    if (!gateway) throw new Error(NOT_CONFIGURED);
    if (!(await store.claim(row.id))) return false; // another run is creating it
    // An earlier try may have created the task and then lost the reply.
    let id = row.claimed_at ? await gateway.findByTitle(row.title) : null;
    if (!id && want === "open") {
      id = await gateway.create({ ...plan, title: row.title });
    } else if (id && want !== "open") {
      await gateway.setState(id, want);
    } else if (id) {
      await gateway.setDates(id, plan.startDate, plan.dueDate);
    }
    await store.patch(row.id, {
      macro_task_id: id,
      synced_state: want,
      start_date: plan.startDate,
      due_date: plan.dueDate,
      attempts: 0,
      last_error: null,
    });
    return true;
  }

  const datesMoved =
    want === "open" && (row.start_date !== plan.startDate || row.due_date !== plan.dueDate);
  if (row.synced_state === want && !datesMoved) {
    if (row.last_error) await store.patch(row.id, { last_error: null, attempts: 0 });
    return false;
  }
  if (!gateway) throw new Error(NOT_CONFIGURED);

  if (want === "canceled" && (await gateway.isCompleted(row.macro_task_id))) {
    await store.patch(row.id, {
      synced_state: "completed",
      completed_at: new Date().toISOString(),
      completed_by: "Macro",
      attempts: 0,
      last_error: null,
    });
    return false;
  }
  if (datesMoved) await gateway.setDates(row.macro_task_id, plan.startDate, plan.dueDate);
  if (row.synced_state !== want) {
    await gateway.setState(row.macro_task_id, want === "open" ? "not_started" : want);
  }
  await store.patch(row.id, {
    synced_state: want,
    ...(datesMoved ? { start_date: plan.startDate, due_date: plan.dueDate } : {}),
    attempts: 0,
    last_error: null,
  });
  return true;
}

/** For request and admin flows: Macro trouble must never break them. */
export async function syncTasksSafely(kind: Kind, reservationId: string, actor?: string | null) {
  try {
    const result = await syncTasks(kind, reservationId, { actor });
    if (result.errors.length) console.error("[reservation-tasks]", kind, reservationId, result.errors);
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[reservation-tasks]", kind, reservationId, message);
    return { written: 0, errors: [message] };
  }
}

/** Record a step as done, then complete its Macro task. */
export async function markStepDone(kind: Kind, reservationId: string, step: Step, actor: string) {
  // Make sure the row exists even if the first sync never ran.
  await syncTasksSafely(kind, reservationId, actor);
  const { data, error } = await createAdminClient()
    .from("reservation_tasks")
    .update({
      completed_at: new Date().toISOString(),
      completed_by: actor,
      attempts: 0,
      updated_at: new Date().toISOString(),
    })
    .eq(column(kind), reservationId)
    .eq("step", step)
    .is("completed_at", null)
    .select("id");
  if (error) throw new Error(`Couldn't save: ${error.message}`);
  if (data?.length) {
    const { error: logError } = await createAdminClient()
      .from(kind === "gear" ? "gear_activity" : "spaces_activity")
      .insert({
        reservation_id: reservationId,
        actor_email: actor,
        action: "task_completed",
        detail: { step },
      });
    if (logError) console.error("[reservation-tasks] activity log failed", logError.message);
  }
  return syncTasksSafely(kind, reservationId, actor);
}

/** Cron entry point: upcoming requests plus every task not yet settled. */
export async function syncAllTasks() {
  const supabase = createAdminClient();
  const cutoff = new Date(Date.now() - DAY_MS).toISOString();
  const [gear, spaces, open] = await Promise.all([
    supabase.from("gear_reservations").select("id").gte("return_at", cutoff)
      .not("status", "in", "(denied,cancelled)").limit(500),
    supabase.from("spaces_reservations").select("id").gte("load_out_at", cutoff).eq("origin", "web")
      .not("status", "in", "(denied,cancelled)").limit(500),
    supabase.from("reservation_tasks").select("gear_reservation_id,spaces_reservation_id")
      .or("synced_state.is.null,synced_state.eq.open").lt("attempts", MAX_ATTEMPTS).limit(1000),
  ]);
  const failed = gear.error ?? spaces.error ?? open.error;
  if (failed) throw new Error(failed.message);

  const targets = new Map<string, [Kind, string]>();
  for (const r of gear.data ?? []) targets.set(r.id, ["gear", r.id]);
  for (const r of spaces.data ?? []) targets.set(r.id, ["spaces", r.id]);
  for (const r of open.data ?? []) {
    if (r.gear_reservation_id) targets.set(r.gear_reservation_id, ["gear", r.gear_reservation_id]);
    if (r.spaces_reservation_id) targets.set(r.spaces_reservation_id, ["spaces", r.spaces_reservation_id]);
  }

  const total = { configured: macroGateway() !== null, checked: 0, written: 0, errors: [] as string[] };
  for (const [kind, id] of targets.values()) {
    const result = await syncTasks(kind, id, { background: true });
    total.checked++;
    total.written += result.written;
    total.errors.push(...result.errors.map((e) => `${kind} ${id} ${e}`));
  }
  return total;
}

export async function loadTaskRows(kind: Kind, reservationId: string) {
  return supabaseStore().loadRows(kind, reservationId);
}

function supabaseStore(): TaskStore {
  const supabase = createAdminClient();
  return {
    async loadReservation(kind, id) {
      const invoice = await supabase.from("reservation_invoices").select("status")
        .eq(column(kind), id).maybeSingle();
      if (invoice.error) throw new Error(invoice.error.message);
      const invoiceSent = invoice.data?.status === "sent";
      if (kind === "gear") {
        const { data, error } = await supabase.from("gear_reservations")
          .select("id,human_id,status,requester_name,organization,created_at,pickup_at,return_at")
          .eq("id", id).maybeSingle();
        if (error) throw new Error(error.message);
        return data && {
          kind, id, humanId: data.human_id, status: data.status, invoiceSent,
          who: data.organization?.trim() || data.requester_name.trim(),
          createdAt: data.created_at, startsAt: data.pickup_at, endsAt: data.return_at,
        };
      }
      const { data, error } = await supabase.from("spaces_reservations")
        .select("id,human_id,status,origin,requester_name,organization,created_at,load_in_at,load_out_at")
        .eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      // Rows copied from the shared Google calendar aren't requests.
      if (!data || data.origin !== "web") return null;
      return {
        kind, id, humanId: data.human_id, status: data.status, invoiceSent,
        who: data.organization?.trim() || data.requester_name.trim(),
        createdAt: data.created_at, startsAt: data.load_in_at, endsAt: data.load_out_at,
      };
    },
    async loadRows(kind, id) {
      const { data, error } = await supabase.from("reservation_tasks").select("*").eq(column(kind), id);
      if (error) throw new Error(error.message);
      return (data ?? []) as TaskRow[];
    },
    async addRows(kind, id, tasks) {
      const { error } = await supabase.from("reservation_tasks").upsert(
        tasks.map((t) => ({
          [column(kind)]: id, step: t.step, title: t.title,
          start_date: t.startDate, due_date: t.dueDate,
        })),
        { onConflict: `${column(kind)},step`, ignoreDuplicates: true }
      );
      if (error) throw new Error(error.message);
    },
    async claim(rowId) {
      const now = Date.now();
      const { data, error } = await supabase.from("reservation_tasks")
        .update({ claimed_at: new Date(now).toISOString() })
        .eq("id", rowId).is("macro_task_id", null)
        .or(`claimed_at.is.null,claimed_at.lt.${new Date(now - CLAIM_MS).toISOString()}`)
        .select("id");
      if (error) throw new Error(error.message);
      return (data ?? []).length === 1;
    },
    async patch(rowId, patch) {
      const { error } = await supabase.from("reservation_tasks")
        .update({ ...patch, updated_at: new Date().toISOString() }).eq("id", rowId);
      if (error) throw new Error(error.message);
    },
  };
}
