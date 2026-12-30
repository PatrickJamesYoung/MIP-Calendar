import { describe, expect, it } from "vitest";
import { contactEmail, contactFieldErrors, contactRecipients, contactSchema } from "./message";

const good = { name: "Ada Example", email: "ada@example.org", message: "Hello" };

describe("contactSchema", () => {
  it("trims what was typed", () => {
    expect(contactSchema.parse({ ...good, name: "  Ada Example " })).toEqual(good);
  });

  it("names each field that needs fixing", () => {
    const result = contactSchema.safeParse({ name: " ", email: "nope", message: "x".repeat(5001) });
    expect(result.success).toBe(false);
    expect(Object.keys(contactFieldErrors(result.error!)).sort()).toEqual(["email", "message", "name"]);
  });
});

describe("contactRecipients", () => {
  it("uses the fallback when the setting is missing or blank", () => {
    expect(contactRecipients(undefined, "a@example.org")).toEqual(["a@example.org"]);
    expect(contactRecipients(" , ", "a@example.org")).toEqual(["a@example.org"]);
  });

  it("splits a list", () => {
    expect(contactRecipients("b@example.org, c@example.org", "a@example.org")).toEqual([
      "b@example.org",
      "c@example.org",
    ]);
  });
});

describe("contactEmail", () => {
  it("escapes what the sender typed and keeps the subject on one line", () => {
    const mail = contactEmail(
      { ...good, name: "Ada\r\nBcc: x", message: "<script>\nline two" },
      "https://example.org/admin/contact"
    );
    expect(mail.subject).toBe("Website message from Ada Bcc: x");
    expect(mail.html).toContain("&lt;script&gt;<br>line two");
    expect(mail.html).not.toContain("<script>");
    expect(mail.text).toContain("<script>\nline two");
  });
});
