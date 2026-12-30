"use server";

import { headers } from "next/headers";
import {
  contactEmail,
  contactFieldErrors,
  contactRecipients,
  contactSchema,
  type ContactMessage,
} from "@/lib/contact/message";
import type { ContactField } from "@/lib/contact/fields";
import { resendSend } from "@/lib/email/resend-client";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { CONTACT, NEW_SITE_ENABLED } from "@/lib/site-nav";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyTurnstile } from "@/lib/turnstile";

export type ContactResult =
  | { ok: true }
  | { ok: false; error: string; fields?: Partial<Record<ContactField, string>> };

const RATE_LIMIT = { name: "contact", max: 5, windowMs: 60 * 60 * 1000 } as const;

async function save(message: ContactMessage): Promise<boolean> {
  try {
    const { error } = await createAdminClient().from("contact_messages").insert(message);
    if (error) console.error("[contact] save failed:", error.message);
    return !error;
  } catch (e) {
    console.error("[contact] save failed:", (e as Error).message);
    return false;
  }
}

async function email(message: ContactMessage): Promise<boolean> {
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.movementinfrastructureproject.org";
  const result = await resendSend({
    from: process.env.EMAIL_FROM ?? "MIP Website <onboarding@resend.dev>",
    to: contactRecipients(process.env.CONTACT_NOTIFY_EMAILS, CONTACT.email),
    replyTo: message.email,
    logTag: "contact",
    ...contactEmail(message, `${siteUrl}/admin/contact`),
  });
  if (!result.ok) console.error("[contact] email failed:", result.error);
  return result.ok;
}

/**
 * Handles the Contact form: saves the message for the admin list and emails
 * it to MIP. The sender is told it went through if either one worked, since
 * the message has reached MIP; only when both fail are they asked to email.
 *
 * Nothing is emailed to the sender, so the form cannot be used to send mail
 * to someone else's address.
 */
export async function sendContactMessage(formData: FormData): Promise<ContactResult> {
  if (!NEW_SITE_ENABLED) return { ok: false, error: "This form is not available." };

  // A field people never see. Anything in it came from a bot; pretend it worked.
  if (formData.get("website")) return { ok: true };

  const parsed = contactSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    message: String(formData.get("message") ?? ""),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the fields marked below.",
      fields: contactFieldErrors(parsed.error),
    };
  }

  const ip = clientIpFromHeaders(await headers());
  const rate = checkRateLimit(ip, RATE_LIMIT);
  if (!rate.ok) {
    return {
      ok: false,
      error: `You have sent several messages already. Try again in ${Math.ceil(
        rate.retryInSec / 60
      )} minutes, or email ${CONTACT.email}.`,
    };
  }

  const check = await verifyTurnstile(
    String(formData.get("turnstile_token") ?? "") || null,
    ip !== "unknown" ? ip : undefined
  );
  if (!check.ok) {
    console.warn("[contact] spam check failed:", check.error);
    return {
      ok: false,
      error: `The spam check did not finish. Wait a moment and try again, or email ${CONTACT.email}.`,
    };
  }

  const [saved, emailed] = await Promise.all([save(parsed.data), email(parsed.data)]);
  if (!saved && !emailed) {
    return {
      ok: false,
      error: `Your message could not be sent. Please email ${CONTACT.email} instead.`,
    };
  }
  return { ok: true };
}
