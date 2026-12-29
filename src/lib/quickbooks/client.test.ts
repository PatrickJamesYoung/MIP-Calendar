import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ acquired: true, rpc: vi.fn(), released: [] as unknown[][] }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: m.rpc,
    from: (table: string) => {
      const filters: unknown[] = [table];
      const chain = {
        delete: () => chain,
        eq: (column: string, value: unknown) => { filters.push(column, value); return chain; },
        then: (resolve: (r: unknown) => unknown) => {
          m.released.push(filters);
          return Promise.resolve(resolve({ error: null }));
        },
      };
      return chain;
    },
  }),
}));
import { withLock } from "./client";

beforeEach(() => {
  m.acquired = true; m.released = [];
  m.rpc.mockReset().mockImplementation(async () => ({ data: m.acquired, error: null }));
});

describe("invoice lock", () => {
  it("runs the work under a qbo_locks lock and releases only its own lock", async () => {
    await expect(withLock("invoice:1", async () => "done")).resolves.toBe("done");
    const [name, args] = m.rpc.mock.calls[0];
    expect(name).toBe("qbo_acquire_lock");
    expect(args.p_resource).toBe("invoice:1");
    expect(m.released).toEqual([["qbo_locks", "resource", "invoice:1", "owner", args.p_owner]]);
  });
  it("releases the lock when the work fails", async () => {
    await expect(withLock("invoice:1", async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(m.released).toHaveLength(1);
  });
  it("does not run the work when another operation holds the lock", async () => {
    m.acquired = false;
    const work = vi.fn();
    await expect(withLock("invoice:1", work)).rejects.toThrow("Another invoice operation");
    expect(work).not.toHaveBeenCalled();
    expect(m.released).toHaveLength(0);
  });
});
