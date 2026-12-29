import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ apply: vi.fn() }));
vi.mock("@/lib/quickbooks/invoices", () => ({ applyZapierCallback: m.apply }));
import { POST } from "./route";

const secret = "s".repeat(40);
const body = { request_id: "12345678-1234-4234-8234-123456789abc", invoice_id: 145 };
const call = (token: string, payload: unknown) => POST(new NextRequest("https://portal.example/api/zapier/invoice-callback", {
  method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(payload),
}));
beforeEach(() => { vi.stubEnv("ZAPIER_INVOICE_CALLBACK_SECRET", secret); m.apply.mockReset(); });
afterEach(() => vi.unstubAllEnvs());

describe("Zapier invoice callback route", () => {
  it("links the invoice for an authenticated callback", async () => {
    m.apply.mockResolvedValue({ matched: true, row: { status: "created", qbo_invoice_id: "145" } });
    const res = await call(secret, body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: "created", invoice_id: "145" });
    expect(m.apply).toHaveBeenCalledWith(expect.objectContaining({ invoice_id: "145", status: "created" }));
  });
  it("rejects a wrong secret or an incomplete body without touching invoices", async () => {
    expect((await call("wrong", body)).status).toBe(401);
    expect((await call(secret, { request_id: body.request_id })).status).toBe(400);
    expect(m.apply).not.toHaveBeenCalled();
  });
  it("returns 404 for an unknown request", async () => {
    m.apply.mockResolvedValue({ matched: false });
    expect((await call(secret, body)).status).toBe(404);
  });
});
