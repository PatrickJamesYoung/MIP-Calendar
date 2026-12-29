import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db, withLock } from "./client";
import { allocateCents, slidingScale, draftSchema, etDate, plusDays,
  type InvoiceDraft, type InvoiceSnapshot, type ReservationKind } from "./model";
import { buildZapierPayload, postToZapier, snapshotFromCallback, zapierConfiguration,
  ZapierRejected, type ZapierCallback } from "./zapier";

export type InvoiceRow = {
  id: string; draft: InvoiceDraft; revision: number;
  status: "draft" | "creating" | "created" | "sending" | "sent";
  realm_id: string | null; environment: string | null;
  create_request_id: string | null; send_request_id: string | null;
  create_started_at: string | null; send_started_at: string | null;
  create_payload: Record<string, unknown> | null;
  qbo_invoice_id: string | null; snapshot: InvoiceSnapshot | null;
  sent_at: string | null; last_error: string | null;
  gear_reservation_id: string | null; spaces_reservation_id: string | null;
};
async function patch(id: string, values: Record<string, unknown>) {
  const { error } = await db().from("reservation_invoices").update({
    ...values, updated_at: new Date().toISOString(),
  }).eq("id", id);
  if (error) throw new Error("Could not save invoice state. Do not create a replacement; retry this invoice.");
}
export async function readInvoice(id: string): Promise<InvoiceRow> {
  z.uuid().parse(id);
  const { data, error } = await db().from("reservation_invoices").select("*").eq("id", id).single();
  if (error || !data) throw new Error("Invoice record not found.");
  return data as InvoiceRow;
}
async function audit(row: InvoiceRow, actor: string, action: string) {
  const { error } = await db().from("qbo_invoice_activity").insert({
    invoice_id: row.id, actor_email: actor, action,
  });
  if (error) console.error("[qbo] invoice activity write failed", row.id);
}

/** Opening this authenticated page creates only a local draft, never a QBO invoice. */
export async function loadReservationInvoice(kind: ReservationKind, humanId: string, actor: string) {
  const prefix = kind === "gear" ? "gear" : "spaces";
  const { data: r, error } = await db().from(`${prefix}_reservations`).select("*").eq("human_id", humanId).single();
  if (error || !r) throw new Error("Reservation not found.");
  const foreignKey = `${prefix}_reservation_id`;
  const current = await db().from("reservation_invoices").select("*").eq(foreignKey, r.id).maybeSingle();
  if (current.error) throw new Error("Invoice database setup is missing or unavailable. Apply migration 0111.");
  if (current.data) return { row: current.data as InvoiceRow, title: humanId };
  const { data: lines, error: lineError } = await db().from(`${prefix}_reservation_lines`)
    .select("*").eq("reservation_id", r.id).order("id");
  if (lineError || !lines?.length) throw new Error("This reservation has no invoiceable lines.");
  const amounts = allocateCents(lines.map(l => Number(l.line_full ?? 0)), Number(r.contribution_total ?? 0));
  const today = etDate();
  const settingKey = r.org_tier ? `tier_${r.org_tier}_label` : "";
  const label = settingKey
    ? (await db().from(`${prefix}_settings`).select("value").eq("key", settingKey).maybeSingle()).data?.value
    : null;
  const scale = slidingScale({
    tier: r.org_tier, multiplier: Number(r.contribution_multiplier ?? 1),
    listedTotal: Number(r.subtotal_full ?? 0), contribution: Number(r.contribution_total ?? 0),
    label: typeof label === "string" ? label : null,
  });
  const reference = `${humanId}${r.event_title ? `: ${r.event_title}` : ""}`;
  const draft: InvoiceDraft = {
    customerId: "", customerName: String(r.organization || r.requester_name || "").slice(0, 100),
    email: r.requester_email || "", invoiceDate: today, dueDate: plusDays(today, 15),
    memo: (scale ? `${reference}\n\n${scale.memo}` : reference).slice(0, 1000),
    lines: lines.map((l, i) => ({
      description: `${l.name_snapshot}${kind === "spaces" ? " (hours)" : ""}${scale ? scale.format(Number(l.line_full ?? 0)) : ""}`.slice(0, 500),
      quantity: Number(kind === "gear" ? l.quantity : l.hours_billed) || 1, amount: amounts[i],
    })),
  };
  const { error: insertError } = await db().from("reservation_invoices")
    .upsert({ [foreignKey]: r.id, draft, created_by: actor },
      { onConflict: foreignKey, ignoreDuplicates: true });
  if (insertError) throw new Error("Could not create the local invoice draft.");
  const saved = await db().from("reservation_invoices").select("*").eq(foreignKey, r.id).single();
  if (saved.error) throw new Error("Could not load the saved draft.");
  return { row: saved.data as InvoiceRow, title: humanId };
}

export async function saveDraft(id: string, revision: number, input: unknown, actor: string) {
  const draft = draftSchema.parse(input);
  return withLock(`invoice:${id}`, async () => {
    const row = await readInvoice(id);
    if (row.status !== "draft") throw new Error("This draft has already been submitted to QuickBooks and is locked.");
    if (row.revision !== revision) throw new Error("Another admin changed this draft. Reload before saving.");
    await patch(id, { draft, revision: revision + 1, last_error: null });
    await audit(row, actor, "draft_saved");
    return readInvoice(id);
  });
}
async function reservationHumanId(row: InvoiceRow): Promise<{ kind: ReservationKind; humanId: string }> {
  const kind: ReservationKind = row.gear_reservation_id ? "gear" : "spaces";
  const { data, error } = await db().from(`${kind}_reservations`).select("human_id")
    .eq("id", row.gear_reservation_id || row.spaces_reservation_id).single();
  if (error || !data?.human_id) throw new Error("Reservation for this invoice was not found.");
  return { kind, humanId: String(data.human_id) };
}

/**
 * Button → Zapier. Freezes the payload and request ID before the external
 * call; a resend reuses both. The record stays "creating" until the Zap's
 * authenticated callback reports the QuickBooks invoice ID.
 */
export async function createInvoice(id: string, revision: number, actor: string) {
  const config = zapierConfiguration();
  return withLock(`invoice:${id}`, async () => {
    let row = await readInvoice(id);
    if (row.qbo_invoice_id) return row;
    if (!["draft", "creating"].includes(row.status)) throw new Error("Invoice is not ready to create.");
    if (row.status === "draft" && row.revision !== revision) throw new Error("Draft changed. Review the latest saved version.");
    const firstAttempt = row.status === "draft";
    const draft = draftSchema.parse(row.draft);
    if (firstAttempt) {
      const { kind, humanId } = await reservationHumanId(row);
      const requestId = randomUUID();
      const payload = buildZapierPayload({
        draft, kind, humanId, invoiceRecordId: row.id, requestId,
        callbackUrl: config.callbackUrl, requestedBy: actor,
      });
      await patch(id, {
        status: "creating", realm_id: "zapier", environment: "production",
        create_request_id: requestId, create_started_at: new Date().toISOString(),
        create_payload: payload, last_error: null,
      });
      row = await readInvoice(id);
    }
    try {
      await postToZapier(row.create_payload as ReturnType<typeof buildZapierPayload>);
      await patch(id, { last_error: null });
      await audit(row, actor, firstAttempt ? "invoice_requested_via_zapier" : "invoice_request_resent_to_zapier");
      return readInvoice(id);
    } catch (e) {
      const reset = firstAttempt && e instanceof ZapierRejected;
      await patch(id, {
        last_error: (e as Error).message,
        ...(reset ? { status: "draft", create_payload: null, create_request_id: null, create_started_at: null, realm_id: null, environment: null } : {}),
      });
      throw e;
    }
  });
}

/** Called by the authenticated Zapier callback route. Idempotent. */
export async function applyZapierCallback(cb: ZapierCallback) {
  const { data, error } = await db().from("reservation_invoices").select("*")
    .eq("create_request_id", cb.request_id).maybeSingle();
  if (error) throw new Error("Invoice lookup failed.");
  if (!data) return { matched: false as const };
  const row = data as InvoiceRow;
  return withLock(`invoice:${row.id}`, async () => {
    const current = await readInvoice(row.id);
    if (current.qbo_invoice_id) {
      if (cb.invoice_id && cb.invoice_id !== current.qbo_invoice_id) {
        await audit(current, "zapier", `duplicate_callback_different_invoice:${cb.invoice_id}`);
        await patch(row.id, { last_error: `Zapier reported a second QuickBooks invoice (ID ${cb.invoice_id}) for this request. Void the duplicate in QuickBooks.` });
      }
      return { matched: true as const, row: await readInvoice(row.id) };
    }
    if (cb.status === "failed") {
      await patch(row.id, { last_error: `Zapier reported a failure: ${cb.error || "no details"}. Fix it in Zapier, then resend from this page.` });
      await audit(current, "zapier", "zapier_reported_failure");
      return { matched: true as const, row: await readInvoice(row.id) };
    }
    const draft = draftSchema.parse(current.draft);
    const saved = snapshotFromCallback(cb, draft);
    const subtotal = draft.lines.reduce((s, l) => s + l.amount, 0);
    await patch(row.id, {
      qbo_invoice_id: saved.id, snapshot: saved,
      status: saved.emailStatus === "EmailSent" ? "sent" : "created",
      ...(saved.emailStatus === "EmailSent" ? { sent_at: new Date().toISOString() } : {}),
      last_error: saved.total + 0.005 < subtotal
        ? `QuickBooks total ${saved.total.toFixed(2)} is below the portal subtotal ${subtotal.toFixed(2)}. Check the invoice in QuickBooks.`
        : null,
    });
    await audit(current, "zapier", "invoice_created_in_quickbooks_via_zapier");
    return { matched: true as const, row: await readInvoice(row.id) };
  });
}
