"use server";

import { after } from "next/server";
import { syncTasksSafely } from "@/lib/reservation-tasks/sync";
import { headers } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyTurnstile } from "@/lib/turnstile";
import { sendGearTemplateEmail } from "@/lib/gear/email";
import { notifyOrganizersOfNewGearRequest } from "@/lib/gear/notify";
import { parseCart } from "./cart";
import { datetimeLocalToUtcIso } from "@/lib/ingest/normalize";
import { RESERVATION_POLICY_VERSION } from "@/lib/reservation-policy-version";
import {
  CHECK_FAILED,
  SAVE_FAILED,
  SPAM_CHECK_FAILED,
  plainFieldProblem,
} from "@/lib/reservation-dates";

const reserveSchema = z.object({
  requester_name: z.string().min(1).max(120),
  requester_email: z.string().email().max(255),
  requester_phone: z.string().max(40).optional().or(z.literal("")),
  organization: z.string().max(200).optional().or(z.literal("")),
  org_tier: z.enum(["full", "mid", "low"]),
  event_description: z.string().min(1).max(2000),
  pickup_at: z.string().min(1),
  return_at: z.string().min(1),
  pickup_location: z.string().max(300).optional().or(z.literal("")),
  acknowledged_tentative: z.literal("true"),
  acknowledged_policies: z.literal(RESERVATION_POLICY_VERSION),
  cart: z.string().min(1).max(2000),
});

export type SubmitResult =
  | { ok: true; humanId: string }
  | { ok: false; error: string };

export async function submitReservationAction(
  formData: FormData
): Promise<SubmitResult> {
  // ---- 1. Parse + validate form ------------------------------------------
  const raw = Object.fromEntries(formData.entries()) as Record<string, string>;

  // Pull follow-up answers out of the raw record so they don't confuse Zod
  // (their keys are dynamic: follow_up_answer__<slug>).
  const followUpAnswers = new Map<string, string>();
  for (const [key, value] of Object.entries(raw)) {
    if (!key.startsWith("follow_up_answer__")) continue;
    const slug = key.slice("follow_up_answer__".length).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) continue;
    const trimmed = (value ?? "").toString().trim().slice(0, 500);
    if (trimmed) followUpAnswers.set(slug, trimmed);
  }

  const parsed = reserveSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: plainFieldProblem(first?.path[0]?.toString()),
    };
  }
  const v = parsed.data;

  // ---- 2. Turnstile ------------------------------------------------------
  const token = (raw["cf-turnstile-response"] as string | undefined) ?? null;
  const h = await headers();
  const remoteIp =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    h.get("x-real-ip") ??
    undefined;
  const captchaResult = await verifyTurnstile(token, remoteIp);
  if (!captchaResult.ok) {
    console.warn("[gear-reserve] spam check failed:", captchaResult.error);
    return { ok: false, error: SPAM_CHECK_FAILED };
  }

  // ---- 3. Timing validation ---------------------------------------------
  // The reserve form uses <input type="datetime-local"> which submits a
  // naked "YYYY-MM-DDTHH:MM" string. MIP is in DC and every gear pickup /
  // return happens on Eastern time regardless of the requester's location,
  // so always interpret those wall-clock values as America/New_York rather
  // than the server's local tz (UTC on Vercel).
  let pickup: Date, rtn: Date;
  try {
    pickup = new Date(datetimeLocalToUtcIso(v.pickup_at));
    rtn = new Date(datetimeLocalToUtcIso(v.return_at));
  } catch {
    return { ok: false, error: "Choose a pickup and a return date and time." };
  }
  if (Number.isNaN(pickup.getTime()) || Number.isNaN(rtn.getTime())) {
    return { ok: false, error: "Choose a pickup and a return date and time." };
  }
  if (rtn <= pickup) {
    return { ok: false, error: "The return time must be after the pickup time." };
  }

  const supabase = createAdminClient();

  // ---- 4. Fetch settings needed for pricing + notice check --------------
  const { data: settingsRows, error: settingsErr } = await supabase
    .from("gear_settings")
    .select("key,value")
    .in("key", [
      "min_notice_hours",
      "tier_full_multiplier",
      "tier_mid_multiplier",
      "tier_low_multiplier",
      "tier_multipliers",
    ]);
  if (settingsErr) {
    console.error("[gear-reserve] settings load failed:", settingsErr.message);
    return { ok: false, error: CHECK_FAILED };
  }
  const s = new Map((settingsRows ?? []).map((r) => [r.key, r.value]));
  const minNoticeHours = (s.get("min_notice_hours") as number) ?? 48;

  const now = new Date();
  const hoursNotice = (pickup.getTime() - now.getTime()) / 3_600_000;
  if (hoursNotice < minNoticeHours) {
    return {
      ok: false,
      error: `Pickup must be at least ${minNoticeHours} hours from now. Choose a later time.`,
    };
  }

  const multiplierByTier: Record<string, number> = {
    full: (s.get("tier_full_multiplier") as number) ?? 1,
    mid: (s.get("tier_mid_multiplier") as number) ?? 0.85,
    low: (s.get("tier_low_multiplier") as number) ?? 0.65,
  };
  const multiplier = multiplierByTier[v.org_tier] ?? 1;

  // ---- 5. Resolve cart against catalog ----------------------------------
  const cartEntries = parseCart(v.cart);
  if (cartEntries.length === 0) {
    return { ok: false, error: "Your cart is empty." };
  }
  const slugs = cartEntries.map((c) => c.slug);
  const { data: itemsData, error: itemsErr } = await supabase
    .from("gear_items")
    .select(
      "id,slug,name,quantity_total,suggested_contribution,unit,active"
    )
    .in("slug", slugs);
  if (itemsErr) {
    console.error("[gear-reserve] items load failed:", itemsErr.message);
    return { ok: false, error: CHECK_FAILED };
  }
  const bySlug = new Map((itemsData ?? []).map((it) => [it.slug, it]));

  interface ResolvedLine {
    slug: string;
    item_id: string;
    name_snapshot: string;
    quantity: number;
    unit_contribution: number;
    line_full: number;
    follow_up_answer: string | null;
  }
  const lines: ResolvedLine[] = [];
  for (const entry of cartEntries) {
    const it = bySlug.get(entry.slug);
    if (!it || !it.active) {
      return {
        ok: false,
        error: `Item "${entry.slug}" is no longer available. Please remove it and try again.`,
      };
    }
    const qty = Math.max(1, Math.min(entry.quantity, it.quantity_total));
    const unit = Number(it.suggested_contribution ?? 0);
    lines.push({
      slug: it.slug,
      item_id: it.id,
      name_snapshot: it.name,
      quantity: qty,
      unit_contribution: unit,
      line_full: qty * unit,
      follow_up_answer: followUpAnswers.get(it.slug) ?? null,
    });
  }

  const subtotalFull = lines.reduce((sum, l) => sum + l.line_full, 0);
  const contributionTotal = Math.round(subtotalFull * multiplier * 100) / 100;

  // ---- 6. Generate a human_id -------------------------------------------
  const humanId = await generateHumanId(supabase);

  // ---- 7. Insert reservation + lines ------------------------------------
  const { data: resInsert, error: insertErr } = await supabase
    .from("gear_reservations")
    .insert({
      human_id: humanId,
      status: "tentative",
      requester_name: v.requester_name.trim(),
      requester_email: v.requester_email.trim().toLowerCase(),
      requester_phone: v.requester_phone?.trim() || null,
      organization: v.organization?.trim() || null,
      org_tier: v.org_tier,
      event_description: v.event_description.trim(),
      pickup_at: pickup.toISOString(),
      return_at: rtn.toISOString(),
      pickup_location: v.pickup_location?.trim() || null,
      subtotal_full: subtotalFull,
      contribution_multiplier: multiplier,
      contribution_total: contributionTotal,
      acknowledged_tentative: true,
    })
    .select("id, human_id")
    .single();

  if (insertErr || !resInsert) {
    console.error("[gear-reserve] insert failed:", insertErr?.message ?? "unknown error");
    return { ok: false, error: SAVE_FAILED };
  }

  const { error: linesErr } = await supabase.from("gear_reservation_lines").insert(
    lines.map((l) => ({
      reservation_id: resInsert.id,
      line_type: "item" as const,
      item_id: l.item_id,
      name_snapshot: l.name_snapshot,
      quantity: l.quantity,
      unit_contribution: l.unit_contribution,
      line_full: l.line_full,
      follow_up_answer: l.follow_up_answer,
    }))
  );
  if (linesErr) {
    // Best-effort rollback: delete the reservation row so we don't leave orphans
    await supabase.from("gear_reservations").delete().eq("id", resInsert.id);
    console.error("[gear-reserve] lines insert failed:", linesErr.message);
    return { ok: false, error: SAVE_FAILED };
  }

  // Persist affirmative terms acknowledgement before any external messages/tasks.
  const { error: policyError } = await supabase.from("gear_activity").insert({
    reservation_id: resInsert.id,
    actor_email: v.requester_email.trim().toLowerCase(),
    action: "reservation_policies_accepted",
    detail: { version: RESERVATION_POLICY_VERSION, terms: "/reservations/terms", privacy: "/reservations/privacy" },
  });
  if (policyError) {
    await supabase.from("gear_reservations").delete().eq("id", resInsert.id);
    return { ok: false, error: "Could not record your policy acknowledgement. Please try again." };
  }

  // ---- 7b. Create Macro tasks once the requester has their answer --------
  after(() => syncTasksSafely("gear", resInsert.id));

  // ---- 8. Send acknowledgement + notify organizers (best-effort) --------
  const ackReservation = {
    id: resInsert.id,
    human_id: resInsert.human_id,
    requester_name: v.requester_name,
    requester_email: v.requester_email.trim().toLowerCase(),
    event_description: v.event_description,
    pickup_at: pickup.toISOString(),
    return_at: rtn.toISOString(),
    contribution_total: contributionTotal,
    subtotal_full: subtotalFull,
    organization: v.organization?.trim() || null,
  };
  const ackLines = lines.map((l) => ({
    name_snapshot: l.name_snapshot,
    quantity: l.quantity,
    unit_contribution: l.unit_contribution,
    line_full: l.line_full,
  }));

  // Don't block the response on email failures.
  try {
    await sendGearTemplateEmail({
      templateKey: "submission_ack",
      reservation: ackReservation,
      lines: ackLines,
    });
  } catch (e) {
    console.warn("[gear-reserve] submission_ack failed:", (e as Error).message);
  }

  try {
    await notifyOrganizersOfNewGearRequest({
      reservation: ackReservation,
      lines: ackLines,
      orgTier: v.org_tier,
    });
  } catch (e) {
    console.warn("[gear-reserve] organizer notify failed:", (e as Error).message);
  }

  return { ok: true, humanId: resInsert.human_id };
}

/**
 * Generates a MIP-YYYYMMDD-XXXX identifier. Uses a small retry loop
 * against the unique constraint on gear_reservations.human_id in case
 * of collision (extremely unlikely at our volume).
 */
async function generateHumanId(
  supabase: ReturnType<typeof createAdminClient>
): Promise<string> {
  const today = new Date();
  const yyyy = today.getUTCFullYear();
  const mm = String(today.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(today.getUTCDate()).padStart(2, "0");
  const datePart = `${yyyy}${mm}${dd}`;

  for (let attempt = 0; attempt < 5; attempt++) {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const candidate = `MIP-${datePart}-${suffix}`;
    const { data, error } = await supabase
      .from("gear_reservations")
      .select("id")
      .eq("human_id", candidate)
      .maybeSingle();
    if (error) throw new Error(`human_id lookup failed: ${error.message}`);
    if (!data) return candidate;
  }
  // Fallback — extremely unlikely to reach
  return `MIP-${datePart}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}
