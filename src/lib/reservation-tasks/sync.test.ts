import { beforeEach, describe, expect, it, vi } from "vitest";
import { planTasks, type PlannedTask, type ReservationFacts } from "./plan";
import { MAX_ATTEMPTS, syncTasks, type TaskRow, type TaskStore } from "./sync";
import type { TaskGateway } from "./macro";

const NOW = new Date("2026-12-29T18:00:00Z");
const base: ReservationFacts = {
  kind: "gear", id: "r1", humanId: "MIP-1", who: "Org", status: "tentative",
  createdAt: "2026-12-20T03:30:00Z", // Dec 19, 10:30 PM Eastern
  startsAt: "2027-01-01T14:00:00Z", endsAt: "2027-01-05T03:00:00Z", // Jan 4, 10 PM Eastern
  invoiceSent: false,
};
const byStep = (tasks: PlannedTask[]) => Object.fromEntries(tasks.map((t) => [t.step, t]));

describe("planTasks", () => {
  it("uses Eastern calendar days for all three due dates", () => {
    const t = byStep(planTasks(base));
    expect([t.confirm.startDate, t.confirm.dueDate]).toEqual(["2026-12-19", "2026-12-21"]);
    expect([t.prep.startDate, t.prep.dueDate]).toEqual(["2026-12-29", "2026-12-30"]);
    expect([t.invoice.startDate, t.invoice.dueDate]).toEqual(["2027-01-04", "2027-01-05"]);
  });
  it("keeps short-notice dates between arrival and pickup", () => {
    const t = byStep(planTasks({ ...base, createdAt: "2026-12-31T15:00:00Z" }));
    expect(t.confirm.dueDate).toBe("2027-01-01");
    expect([t.prep.startDate, t.prep.dueDate]).toEqual(["2026-12-31", "2026-12-31"]);
  });
  it("links to the request, and the invoice task to the invoice", () => {
    const t = byStep(planTasks({ ...base, kind: "spaces", humanId: "SPACE-1" }));
    expect(t.confirm.markdown).toContain("https://app.movementinfrastructureproject.org/admin/spaces/SPACE-1)");
    expect(t.prep.markdown).toContain("/admin/spaces/SPACE-1)");
    expect(t.invoice.markdown).toContain("/admin/invoices/spaces/SPACE-1)");
  });
  it.each([
    ["tentative", "open", "open", "open"],
    ["approved", "completed", "open", "open"],
    ["denied", "completed", "canceled", "canceled"],
    ["cancelled", "canceled", "canceled", "canceled"],
    ["picked_up", "completed", "completed", "open"],
    ["in_use", "completed", "completed", "open"],
    ["returned", "completed", "completed", "open"],
    ["completed", "completed", "completed", "open"],
  ])("maps status %s", (status, confirm, prep, invoice) => {
    expect(planTasks({ ...base, status }).map((t) => t.state)).toEqual([confirm, prep, invoice]);
  });
  it("completes the invoice step only once it is sent", () => {
    expect(byStep(planTasks({ ...base, invoiceSent: true })).invoice.state).toBe("completed");
  });
});

function setup(facts: Partial<ReservationFacts> = {}) {
  const reservation = { ...base, ...facts };
  const rows: TaskRow[] = [];
  const store: TaskStore = {
    loadReservation: async () => reservation,
    loadRows: async () => rows.map((r) => ({ ...r })),
    addRows: async (_k, _i, tasks) => {
      for (const t of tasks) rows.push({
        id: t.step, step: t.step, title: t.title, start_date: t.startDate, due_date: t.dueDate,
        macro_task_id: null, synced_state: null, completed_at: null, completed_by: null,
        claimed_at: null, attempts: 0, last_error: null,
      });
    },
    claim: async (id) => {
      const row = rows.find((r) => r.id === id)!;
      if (row.claimed_at && Date.parse(row.claimed_at) > Date.now() - 120_000) return false;
      row.claimed_at = new Date().toISOString();
      return true;
    },
    patch: async (id, p) => void Object.assign(rows.find((r) => r.id === id)!, p),
  };
  const macro = new Map<string, { title: string; state: string; start: string; due: string }>();
  const gateway: TaskGateway = {
    findByTitle: vi.fn(async (title) => [...macro].find(([, t]) => t.title === title)?.[0] ?? null),
    create: vi.fn(async (t) => {
      const id = `m${macro.size + 1}`;
      macro.set(id, { title: t.title, state: "not_started", start: t.startDate, due: t.dueDate });
      return id;
    }),
    setDates: vi.fn(async (id, start, due) => void Object.assign(macro.get(id)!, { start, due })),
    isCompleted: vi.fn(async (id) => macro.get(id)!.state === "completed"),
    setState: vi.fn(async (id, state) => void (macro.get(id)!.state = state)),
  };
  const run = (o = {}) => syncTasks("gear", "r1", { store, gateway, ...o });
  const task = (step: string) => macro.get(rows.find((r) => r.step === step)!.macro_task_id!)!;
  const row = (step: string) => rows.find((r) => r.step === step)!;
  return { reservation, rows, store, gateway, macro, run, task, row };
}

describe("syncTasks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  it("creates three tasks once, however often it runs", async () => {
    const s = setup();
    await s.run(); await s.run();
    expect(s.macro.size).toBe(3);
    expect(s.gateway.setState).not.toHaveBeenCalled();
  });
  it("creates each task once when two runs overlap", async () => {
    const s = setup();
    await s.store.addRows("gear", "r1", planTasks(s.reservation));
    await Promise.all([s.run(), s.run()]);
    expect(s.macro.size).toBe(3);
  });
  it("completes confirm on approval and doesn't undo it later", async () => {
    const s = setup();
    await s.run();
    s.reservation.status = "approved";
    await s.run({ actor: "a@example.org" });
    expect(s.task("confirm").state).toBe("completed");
    expect(s.row("confirm").completed_by).toBe("a@example.org");
    s.reservation.status = "tentative";
    await s.run();
    expect(s.task("confirm").state).toBe("completed");
  });
  it("completes a step marked done by hand", async () => {
    const s = setup();
    await s.run();
    s.row("invoice").completed_at = NOW.toISOString();
    await s.run();
    expect(s.task("invoice").state).toBe("completed");
    expect(s.task("prep").state).toBe("not_started");
  });
  it("moves open tasks when dates change", async () => {
    const s = setup();
    await s.run();
    Object.assign(s.reservation, { startsAt: "2027-01-10T14:00:00Z", endsAt: "2027-01-12T14:00:00Z" });
    await s.run();
    expect(s.task("prep").due).toBe("2027-01-08");
    expect(s.task("invoice").due).toBe("2027-01-13");
  });
  it("cancels open tasks but leaves one finished in Macro", async () => {
    const s = setup({ status: "approved" });
    await s.run();
    s.task("prep").state = "completed";
    s.reservation.status = "cancelled";
    await s.run();
    expect(s.task("prep").state).toBe("completed");
    expect(s.task("invoice").state).toBe("canceled");
  });
  it("reopens cancelled tasks when the request is restored", async () => {
    const s = setup({ status: "approved" });
    await s.run();
    s.reservation.status = "cancelled"; await s.run();
    s.reservation.status = "approved"; await s.run();
    expect(s.task("invoice").state).toBe("not_started");
  });
  it("doesn't create a task for a step already finished", async () => {
    const s = setup({ status: "approved" });
    await s.run();
    expect(s.macro.size).toBe(2);
    expect(s.row("confirm").synced_state).toBe("completed");
  });
  it("finds the task instead of duplicating it when Macro's reply was lost", async () => {
    const s = setup();
    const create = s.gateway.create;
    s.gateway.create = async (t) => { await create(t); throw new Error("timeout"); };
    expect((await s.run()).errors).toHaveLength(3);
    s.gateway.create = create;
    vi.setSystemTime(new Date(NOW.getTime() + 15 * 60_000));
    expect((await s.run({ background: true })).errors).toEqual([]);
    expect(s.macro.size).toBe(3);
    expect(s.rows.every((r) => r.macro_task_id && !r.last_error && r.attempts === 0)).toBe(true);
  });
  it("retries a failed completion", async () => {
    const s = setup();
    await s.run();
    s.reservation.status = "approved";
    const setState = s.gateway.setState;
    s.gateway.setState = async () => { throw new Error("503"); };
    await s.run();
    expect(s.row("confirm").last_error).toBe("503");
    s.gateway.setState = setState;
    await s.run({ background: true });
    expect(s.task("confirm").state).toBe("completed");
  });
  it("waits for the key without using up retries, then catches up", async () => {
    const s = setup();
    await s.run({ gateway: null });
    expect(s.rows.map((r) => r.attempts)).toEqual([0, 0, 0]);
    await s.run({ background: true });
    expect(s.macro.size).toBe(3);
  });
  it("stops background retries at the limit", async () => {
    const s = setup();
    await s.store.addRows("gear", "r1", planTasks(s.reservation));
    s.rows.forEach((r) => (r.attempts = MAX_ATTEMPTS));
    await s.run({ background: true });
    expect(s.macro.size).toBe(0);
  });
  it("leaves long-finished reservations alone", async () => {
    const s = setup({ startsAt: "2026-06-01T14:00:00Z", endsAt: "2026-06-02T14:00:00Z" });
    await s.run();
    expect(s.rows).toHaveLength(0);
  });
});
