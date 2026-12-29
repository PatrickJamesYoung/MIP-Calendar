import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
type Row = Record<string, unknown>;
const m = vi.hoisted(() => ({ invoice: null as Record<string, unknown> | null, inserts: 0, tables: [] as string[] }));
vi.mock("./client", () => ({
  withLock: async (_r: string, fn: () => Promise<unknown>) => fn(),
  db: () => ({
    from: (table: string) => {
      m.tables.push(table);
      const one = () => table === "reservation_invoices" ? m.invoice
        : table.endsWith("_settings") ? { value: "Small organization" }
        : { id: "r1", human_id: "R-1", organization: "Org", requester_email: "a@example.org", event_title: "Rally",
            org_tier: "mid", contribution_multiplier: 0.85, subtotal_full: 200, contribution_total: 170 };
      const chain = {
        select: () => chain, eq: () => chain,
        order: async () => ({ data: [
          { name_snapshot: "First", quantity: 2, hours_billed: 3, line_full: 150 },
          { name_snapshot: "Second", quantity: 1, hours_billed: 1, line_full: 50 },
        ], error: null }),
        upsert: async (v: Row) => { m.inserts++; m.invoice = { id: "i1", status: "draft", revision: 1, ...v }; return { error: null }; },
        single: async () => ({ data: one(), error: null }),
        maybeSingle: async () => ({ data: one(), error: null }),
      };
      return chain;
    },
  }),
}));
import { loadReservationInvoice } from "./invoices";

const fetchMock = vi.fn();
beforeEach(() => {
  m.invoice = null; m.inserts = 0; m.tables = [];
  // Opening an invoice must work even when Zapier is not configured.
  vi.stubEnv("ZAPIER_INVOICE_WEBHOOK_URL", ""); vi.stubEnv("ZAPIER_INVOICE_CALLBACK_SECRET", "");
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("opening a reservation invoice", () => {
  it.each([["gear", 2], ["spaces", 3]] as const)("creates one local %s draft without contacting anyone", async (kind, quantity) => {
    const { row } = await loadReservationInvoice(kind, "R-1", "admin@example.org");
    await loadReservationInvoice(kind, "R-1", "admin@example.org");
    expect(m.inserts).toBe(1);
    expect(row).toMatchObject({ status: "draft", [`${kind}_reservation_id`]: "r1" });
    expect(row.draft.lines.map(l => l.amount)).toEqual([127.5, 42.5]);
    expect(row.draft.lines[0].quantity).toBe(quantity);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(m.tables).not.toContain("qbo_connection");
  });
  it.each([["zapier", "production"], ["123", "sandbox"]])("still shows an existing invoice from %s/%s unchanged", async (realm_id, environment) => {
    m.invoice = { id: "i1", status: "sent", realm_id, environment, qbo_invoice_id: "145", snapshot: { number: "1001" } };
    const { row } = await loadReservationInvoice("gear", "R-1", "a");
    expect(row).toEqual(m.invoice);
    expect(m.inserts).toBe(0);
  });
});
