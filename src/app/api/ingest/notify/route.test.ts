import { expect, test, vi } from "vitest";
import { POST } from "./route";
import { sendAdminEmail } from "@/lib/email";

vi.mock("@/lib/ingest/handler", () => ({ withIngestAuth: (fn: unknown) => fn }));
vi.mock("@/lib/email", () => ({ sendAdminEmail: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/email/resend-client", () => ({ escapeHtml: (s: string) => s.replaceAll("&", "&amp;") }));

test("source failures and review links appear in both formats", async () => {
  const handler = POST as unknown as (input: unknown) => Promise<Response>;
  await handler({ body: { health: {
    "Busboys & Poets": { status: "Failed", found: 0, submitted: 0, last: "yesterday" },
    PopVille: { status: "OK", found: 20, submitted: 2, last: "today" }
  } } });
  const email = vi.mocked(sendAdminEmail).mock.calls[0][0];
  for (const body of [email.bodyHtml, email.bodyText]) {
    expect(body).toContain("Failed");
    expect(body).toContain("yesterday");
    expect(body).toContain("20 found · 2 submitted");
    expect(body).toContain("/admin/submissions");
  }
  expect(email.bodyHtml).toContain("Busboys &amp; Poets");
});
