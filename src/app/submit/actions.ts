"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyTurnstile } from "@/lib/turnstile";
import {
  notifyAdminsOfNewSubmission,
  emailSubmitterReceived,
} from "@/lib/email";
import { uploadSubmissionImage } from "@/lib/storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { checkEventDates, withHttps } from "./checks";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

// A web address field: "https://" is added when it was left off, then the
// result has to be a real address.
const webAddress = z.preprocess(
  (v) => (typeof v === "string" ? withHttps(v) : v),
  z
    .string()
    .url("Enter a full web address, like https://example.org/event.")
    .max(500, "That address is too long. Keep it under 500 characters.")
    .optional()
    .or(z.literal(""))
);

// zod schema — mirrors form fields. Every message here can be shown to a
// visitor as written, so each one says what to do in plain words.
const submitSchema = z.object({
  // Submitter
  submitter_name: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(120, "Keep your name under 120 characters."),
  submitter_email: z
    .string()
    .trim()
    .email("Enter an email address, like name@example.org.")
    .max(255, "That email address is too long."),
  submitter_phone: z
    .string()
    .max(40, "Keep the phone number under 40 characters.")
    .optional()
    .or(z.literal("")),

  // Event
  title: z
    .string()
    .trim()
    .min(3, "Enter a title of at least 3 characters.")
    .max(200, "Keep the title under 200 characters."),
  description: z
    .string()
    .max(5000, "Keep the description under 5,000 characters.")
    .optional()
    .or(z.literal("")),
  starts_at_local: z.string().min(1, "Choose a start date and time."), // "2026-07-20T18:00" (browser datetime-local)
  ends_at_local: z.string().optional().or(z.literal("")),
  all_day: z.enum(["on", "off"]).optional(),
  location_text: z
    .string()
    .max(500, "Keep the location under 500 characters.")
    .optional()
    .or(z.literal("")),
  location_type: z.enum(["in_person", "online", "hybrid"]).optional().or(z.literal("")),
  cost: z.string().max(200, "Keep the cost under 200 characters.").optional().or(z.literal("")),
  host_org: z
    .string()
    .max(200, "Keep the host name under 200 characters.")
    .optional()
    .or(z.literal("")),
  web_link: webAddress,
  image_url: webAddress,
  // overlay_calendar_id is NOT accepted from the client — public submissions
  // always route to the Movement Calendar overlay. Admins can reassign later.
  event_type_id: z.string().uuid().optional().or(z.literal("")),
  accessibility: z.array(z.string()).optional(),

  // Anti-abuse
  turnstile_token: z.string().optional().or(z.literal("")),
  // Honeypot — must be empty
  website: z.string().max(0).optional().or(z.literal("")),
});

/**
 * The validator's own wording ("Invalid enum value…", "Required") is not
 * for visitors. Anything without a plain message of ours gets this instead.
 */
function plainIssue(message: string): string {
  return /^(String|Invalid|Required|Expected|Array|Number|Too (small|big)|Unrecognized)\b/.test(message)
    ? "Check this answer and try again."
    : message;
}

export type SubmitResult =
  | { ok: true; submissionId: string }
  | { ok: false; error: string; fields?: Record<string, string> };

/**
 * Convert a datetime-local string (in America/New_York) to a UTC ISO string.
 * datetime-local values are naive (no timezone), so we interpret them as
 * America/New_York wall-clock time.
 */
function localToUtcIso(localStr: string, tz = "America/New_York"): string {
  // Parse the naive local string as UTC first
  const naive = new Date(`${localStr}:00Z`);
  // Determine the offset that tz uses at that instant
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = dtf.formatToParts(naive);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  const asUtcOfSameWallClock = Date.UTC(
    parseInt(get("year"), 10),
    parseInt(get("month"), 10) - 1,
    parseInt(get("day"), 10),
    parseInt(get("hour"), 10) === 24 ? 0 : parseInt(get("hour"), 10),
    parseInt(get("minute"), 10),
    parseInt(get("second"), 10)
  );
  const offsetMs = asUtcOfSameWallClock - naive.getTime();
  return new Date(naive.getTime() - offsetMs).toISOString();
}

// Rate limit — 5 submissions per IP per hour. See src/lib/rate-limit.ts
// for the shared bucket implementation.
const SUBMIT_RATE_LIMIT = {
  name: "submit",
  max: 5,
  windowMs: 60 * 60 * 1000,
} as const;

export async function submitEventAction(
  formData: FormData
): Promise<SubmitResult> {
  const headerList = await headers();
  const ip =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headerList.get("x-real-ip") ??
    "unknown";
  const userAgent = headerList.get("user-agent") ?? null;

  // Honeypot
  const website = formData.get("website");
  if (typeof website === "string" && website.length > 0) {
    // Silently accept and drop — don't tip off bots
    console.warn("[submit] honeypot triggered from", ip);
    return { ok: true, submissionId: "honeypot" };
  }

  // Rate limit
  const rate = checkRateLimit(ip, SUBMIT_RATE_LIMIT);
  if (!rate.ok) {
    return {
      ok: false,
      error: `Too many submissions. Try again in ${Math.ceil(
        rate.retryInSec / 60
      )} minutes.`,
    };
  }

  // Extract file BEFORE Object.fromEntries so it doesn't get stringified
  const imageFileRaw = formData.get("image_file");
  const imageFile =
    imageFileRaw instanceof File && imageFileRaw.size > 0 ? imageFileRaw : null;
  if (imageFile) {
    if (!ALLOWED_IMAGE_TYPES.has(imageFile.type)) {
      return {
        ok: false,
        error: "Unsupported image type. Please upload JPG, PNG, WebP, or GIF.",
        fields: { image_file: "Unsupported file type" },
      };
    }
    if (imageFile.size > MAX_IMAGE_BYTES) {
      return {
        ok: false,
        error: "Image file is too large. Max size is 5 MB.",
        fields: { image_file: "File too large" },
      };
    }
  }

  // Zod validation (strip File-typed entries so zod doesn't choke)
  const raw: Record<string, FormDataEntryValue> = {};
  for (const [k, v] of formData.entries()) {
    if (v instanceof File) continue;
    raw[k] = v;
  }
  // accessibility is a multi-checkbox; pull as array separately
  const accessibility = formData.getAll("accessibility").map((v) => String(v));
  const parsed = submitSchema.safeParse({ ...raw, accessibility });
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0]?.toString() ?? "form";
      if (!fields[key]) fields[key] = plainIssue(issue.message);
    }
    return { ok: false, error: "Some answers need another look. See the marked fields.", fields };
  }
  const data = parsed.data;

  // Dates: a real start, not already past, and an end that follows it.
  const dateProblem = checkEventDates(
    data.starts_at_local,
    data.ends_at_local ?? "",
    data.all_day === "on"
  );
  if (dateProblem) {
    return {
      ok: false,
      error: "Some answers need another look. See the marked fields.",
      fields: { [dateProblem.field]: dateProblem.message },
    };
  }

  // Turnstile
  const turnstile = await verifyTurnstile(
    data.turnstile_token || null,
    ip !== "unknown" ? ip : undefined
  );
  if (!turnstile.ok) {
    return { ok: false, error: turnstile.error };
  }

  // Build event payload (stored in submissions.event_payload as jsonb)
  const isAllDay = data.all_day === "on";
  let starts_at: string;
  let ends_at: string | null = null;
  try {
    starts_at = isAllDay
      ? localToUtcIso(`${data.starts_at_local.slice(0, 10)}T00:00`)
      : localToUtcIso(data.starts_at_local);
    if (data.ends_at_local) {
      ends_at = isAllDay
        ? localToUtcIso(`${data.ends_at_local.slice(0, 10)}T23:59`)
        : localToUtcIso(data.ends_at_local);
    }
  } catch (e) {
    console.error("[submit] could not read dates", (e as Error).message);
    return {
      ok: false,
      error: "Some answers need another look. See the marked fields.",
      fields: { starts_at_local: "Choose a start date and time." },
    };
  }

  // Look up the Movement Calendar overlay by slug (single source of truth).
  // If the seed row was renamed we fall back to null and admins can retag.
  const supabase = createAdminClient();
  const { data: movementOverlay } = await supabase
    .from("overlay_calendars")
    .select("id")
    .eq("slug", "movement")
    .maybeSingle();

  const event_payload = {
    title: data.title,
    description: data.description || null,
    starts_at,
    ends_at,
    all_day: isAllDay,
    timezone: "America/New_York",
    location_text: data.location_text || null,
    location_type: data.location_type || null,
    cost: data.cost || null,
    host_org: data.host_org || null,
    web_link: data.web_link || null,
    image_url: data.image_url || null,
    overlay_calendar_id: movementOverlay?.id ?? null,
    event_type_id: data.event_type_id || null,
    accessibility: accessibility.length > 0 ? accessibility : [],
  };

  // Insert
  const { data: inserted, error } = await supabase
    .from("submissions")
    .insert({
      submitter_name: data.submitter_name,
      submitter_email: data.submitter_email,
      submitter_phone: data.submitter_phone || null,
      event_payload,
      ip_address: ip !== "unknown" ? ip : null,
      user_agent: userAgent,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    console.error("[submit] insert failed", error);
    return {
      ok: false,
      error:
        "Your event could not be saved. Try again in a few minutes, or email Info@MovementInfrastructureProject.org.",
    };
  }

  // Upload image (if any) and patch the submission with the resulting URL.
  // We do this after insert so we can namespace the object path by submission id.
  if (imageFile) {
    try {
      const publicUrl = await uploadSubmissionImage(imageFile, inserted.id);
      const updatedPayload = { ...event_payload, image_url: publicUrl };
      await supabase
        .from("submissions")
        .update({ event_payload: updatedPayload })
        .eq("id", inserted.id);
    } catch (uploadErr) {
      // Image upload failed but the submission itself is saved. Log and continue —
      // an admin can ask the submitter to resend the image if needed.
      console.error("[submit] image upload failed", uploadErr);
    }
  }

  // Email (fire-and-forget — don't block the response)
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.movementinfrastructureproject.org";
  Promise.allSettled([
    emailSubmitterReceived({
      submitterName: data.submitter_name,
      submitterEmail: data.submitter_email,
      eventTitle: data.title,
    }),
    notifyAdminsOfNewSubmission({
      submissionId: inserted.id,
      submitterName: data.submitter_name,
      submitterEmail: data.submitter_email,
      eventTitle: data.title,
      siteUrl,
    }),
  ]).then((results) => {
    for (const r of results) {
      if (r.status === "rejected") {
        console.error("[submit] email failed", r.reason);
      }
    }
  });

  return { ok: true, submissionId: inserted.id };
}
