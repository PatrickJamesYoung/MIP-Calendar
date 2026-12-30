import { z } from "zod";
import { escapeHtml } from "@/lib/email/resend-client";
import { CONTACT_LIMITS, type ContactField } from "./fields";

/**
 * The contact form's rules and the email it sends. Pure functions, so both
 * can be tested without a server.
 */

export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(CONTACT_LIMITS.name, "Use a shorter name."),
  email: z
    .string()
    .trim()
    .max(CONTACT_LIMITS.email, "Use a shorter email address.")
    .email("Enter an email address like name@example.org."),
  message: z
    .string()
    .trim()
    .min(1, "Write a message.")
    .max(CONTACT_LIMITS.message, `Keep your message under ${CONTACT_LIMITS.message} characters.`),
});

export type ContactMessage = z.infer<typeof contactSchema>;

/** The first problem with each field, for showing beside it. */
export function contactFieldErrors(error: z.ZodError): Partial<Record<ContactField, string>> {
  const fields: Partial<Record<ContactField, string>> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as ContactField;
    fields[key] ??= issue.message;
  }
  return fields;
}

/** Addresses from a comma-separated setting, or the fallback when it is empty. */
export function contactRecipients(setting: string | undefined, fallback: string): string[] {
  const list = (setting ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : [fallback];
}

export function contactEmail(
  message: ContactMessage,
  adminUrl: string
): { subject: string; text: string; html: string } {
  const name = message.name.replace(/\s+/g, " ");
  return {
    subject: `Website message from ${name}`,
    text:
      `${name} (${message.email}) sent a message through the Contact page.\n\n` +
      `${message.message}\n\n` +
      `Reply to this email to answer them.\n` +
      `All messages: ${adminUrl}`,
    html:
      `<div style="max-width:560px;margin:0 auto;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#1b1236;">` +
      `<p><strong>${escapeHtml(name)}</strong> (${escapeHtml(message.email)}) sent a message through the Contact page.</p>` +
      `<p style="padding:16px;background:#f7f5fc;">${escapeHtml(message.message).replace(/\r?\n/g, "<br>")}</p>` +
      `<p>Reply to this email to answer them.</p>` +
      `<p><a href="${escapeHtml(adminUrl)}" style="color:#3d2877;">See all messages</a></p>` +
      `</div>`,
  };
}
