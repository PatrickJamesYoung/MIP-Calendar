import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), inserted: [] as { t: string; r: Record<string, unknown> }[] }));
vi.mock("@/lib/email/gmail-client", () => ({
  isGmailConfigured: () => true, gmailListMessages: h.list, gmailGetMessage: h.get,
  gmailHeader: () => "x", extractBodies: () => ({ text: "hi", html: "" }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (t: string) => ({
      select: (cols: string) => ({
        not: async () => ({
          data: cols.includes("reservation_id")
            ? [{ gmail_thread_id: "T1", reservation_id: "r1" }]
            : [{ gmail_message_id: "seen" }],
          error: null,
        }),
      }),
      insert: async (r: Record<string, unknown>) => { h.inserted.push({ t, r }); return { error: null }; },
    }),
  }),
}));
import { pollReplies, sinceDaysFrom } from "./poll-replies";

describe("reply polling", () => {
  beforeEach(() => { h.inserted.length = 0; h.list.mockReset(); h.get.mockReset(); });

  it("saves only new messages from known threads", async () => {
    h.list.mockResolvedValue({ ok: true, truncated: false, messages: [
      { id: "seen", threadId: "T1" }, { id: "new", threadId: "T1" }, { id: "other", threadId: "T9" },
    ] });
    h.get.mockResolvedValue({ ok: true, message: { id: "new", threadId: "T1", payload: {}, internalDate: "1" } });
    const r = await pollReplies("spaces_email_messages", 30);
    expect(h.list.mock.calls[0][0].q).toBe("-from:me newer_than:30d");
    expect(h.get.mock.calls).toEqual([["new"]]);
    expect(h.inserted).toMatchObject([{ t: "spaces_email_messages", r: { reservation_id: "r1", direction: "inbound" } }]);
    expect(r).toMatchObject({ ok: true, inserted: 1, skippedDuplicate: 1, skippedNoThread: 1 });
  });
  it.each([["", 2], ["?since_days=30", 30], ["?since_days=9999", 365], ["?since_days=-1", 2], ["?since_days=2d", 2]])(
    "reads the look-back from %s", (q, days) => expect(sinceDaysFrom(`https://x.org/a${q}`)).toBe(days));
});
