/**
 * The Daybook send decision, kept apart from HTTP and the database so
 * every branch can be tested.
 *
 * Rules:
 *   1. One issue per (publication_date, edition). The `daybook_sends`
 *      row is claimed BEFORE Buttondown is called; its UNIQUE constraint
 *      makes concurrent sends impossible.
 *   2. Before creating an email, ask Buttondown whether one with this
 *      subject already exists. If it does, record it and stop.
 *   3. A claim is only given up when it is certain nothing was sent:
 *      Buttondown refused the request, or Buttondown could not be asked
 *      and this request had not attempted a send.
 *   4. If the outcome of a send is unknown (timeout, 5xx), the claim is
 *      kept. A later attempt checks Buttondown and either records the
 *      email it finds or, once the claim is older than CLAIM_GRACE_MS and
 *      Buttondown still has nothing, takes the claim over and sends.
 */

import type { Buttondown, ButtondownEmail } from "./buttondown";

/**
 * How long an unconfirmed claim blocks a retry. Long enough that the
 * request holding it has certainly finished (function limit: 60s) and
 * Buttondown's listing would show an email it had created.
 */
export const CLAIM_GRACE_MS = 10 * 60 * 1000;

export type SendRun = { id: string; publication_date: string; edition: string; status: string };
export type SendDraft = { subject: string; rendered_html: string; passed: boolean };
export type Claim = {
  id: string;
  run_id: string;
  buttondown_email_id: string | null;
  archive_url: string | null;
  /** When the claim was taken (the `sent_at` column). */
  claimed_at: string;
};

export interface SendStore {
  getRun(run_id: string): Promise<SendRun | null>;
  getDraft(run_id: string): Promise<SendDraft | null>;
  /** Insert the claim. Returns null if one already exists for this date and edition. */
  claim(run: SendRun): Promise<Claim | null>;
  getClaim(publication_date: string, edition: string): Promise<Claim | null>;
  /**
   * Move an unconfirmed claim to this run and restart its clock. Only
   * succeeds while the claim is still unconfirmed, still held by the same
   * run, and still older than `claimedBefore`; so of two attempts racing
   * to take it over, exactly one wins.
   */
  takeOver(claim: Claim, run_id: string, claimedBefore: string): Promise<boolean>;
  /** Delete an unconfirmed claim. Never deletes one that has an email id. */
  release(claim_id: string): Promise<void>;
  recordEmail(claim_id: string, email: ButtondownEmail): Promise<void>;
  markRun(run_id: string, status: "sent" | "failed", error: string | null): Promise<void>;
}

export type SendResult = { status: number; body: Record<string, unknown> };

export async function sendRun(
  run_id: string,
  store: SendStore,
  buttondown: Buttondown,
  now: () => number = Date.now,
): Promise<SendResult> {
  const run = await store.getRun(run_id);
  if (!run) return { status: 404, body: { error: "run_not_found" } };
  if (run.status !== "rendered") return { status: 409, body: { error: "not_rendered", status: run.status } };

  const draft = await store.getDraft(run_id);
  if (!draft) return { status: 404, body: { error: "draft_missing" } };
  if (!draft.passed) return { status: 409, body: { error: "validation_not_passed" } };

  // Rule 1: take the slot, or find out who holds it.
  let claim = await store.claim(run);
  const own = claim !== null;
  if (!claim) {
    claim = await store.getClaim(run.publication_date, run.edition);
    // The holder released it between our insert and our read.
    if (!claim) return { status: 409, body: { error: "send_in_progress", retry_after_seconds: 60 } };
    if (claim.buttondown_email_id) {
      return { status: 409, body: { error: "already_sent", archive_url: claim.archive_url } };
    }
  }

  // Rule 2: does Buttondown already have this issue?
  const found = await buttondown.findBySubject(draft.subject);
  if (!found.ok) {
    if (own) await store.release(claim.id);
    await store.markRun(run_id, "failed", `buttondown_lookup_failed:${found.error}`);
    return { status: 503, body: { error: "buttondown_lookup_failed", detail: found.error, nothing_sent: true } };
  }
  if (found.match) {
    await store.recordEmail(claim.id, found.match);
    // An email that errored at Buttondown did not go out cleanly; record
    // it so nothing resends, but leave the run for a person to look at.
    const delivered = found.match.status !== "errored";
    if (delivered) await store.markRun(claim.run_id, "sent", null);
    return {
      status: delivered ? 200 : 409,
      body: {
        ok: delivered,
        reconciled: true,
        nothing_sent: true,
        buttondown_status: found.match.status,
        archive_url: found.match.absolute_url,
        ...(delivered ? {} : { error: "buttondown_email_errored" }),
      },
    };
  }

  // Buttondown has nothing. An earlier claim may still be mid-request.
  if (!own) {
    const age = now() - new Date(claim.claimed_at).getTime();
    const wait = { error: "previous_attempt_unconfirmed", claimed_by_run: claim.run_id };
    if (!(age >= CLAIM_GRACE_MS)) {
      return { status: 409, body: { ...wait, retry_after_seconds: Math.ceil((CLAIM_GRACE_MS - age) / 1000) } };
    }
    const cutoff = new Date(now() - CLAIM_GRACE_MS).toISOString();
    if (!(await store.takeOver(claim, run_id, cutoff))) {
      return { status: 409, body: { ...wait, retry_after_seconds: 60 } };
    }
  }

  const res = await buttondown.create({ subject: draft.subject, html: draft.rendered_html });
  if (res.outcome === "rejected") {
    // Rule 3: certain that nothing was sent, so free the slot for a retry.
    await store.release(claim.id);
    await store.markRun(run_id, "failed", `buttondown_send_failed:${res.error}`);
    return { status: 502, body: { error: "buttondown_failed", detail: res.error, nothing_sent: true, retry: "now" } };
  }
  if (res.outcome === "unknown") {
    // Rule 4: keep the slot. The next attempt asks Buttondown first.
    await store.markRun(run_id, "failed", `buttondown_send_unconfirmed:${res.error}`);
    return {
      status: 502,
      body: {
        error: "buttondown_unconfirmed",
        detail: res.error,
        nothing_sent: "unknown",
        retry: `after ${CLAIM_GRACE_MS / 60000} minutes; the retry checks Buttondown before sending`,
      },
    };
  }

  await store.recordEmail(claim.id, res.email);
  await store.markRun(run_id, "sent", null);
  return { status: 200, body: { ok: true, archive_url: res.email.absolute_url } };
}

/**
 * Read-only: what would a send for this run do right now? Touches
 * nothing. Also proves the Buttondown key works without sending.
 */
export async function sendPreflight(
  run_id: string,
  subjectFor: (run: SendRun) => string,
  store: Pick<SendStore, "getRun" | "getDraft" | "getClaim">,
  buttondown: Pick<Buttondown, "findBySubject">,
  now: () => number = Date.now,
): Promise<SendResult> {
  const run = await store.getRun(run_id);
  if (!run) return { status: 404, body: { error: "run_not_found" } };
  const subject = (await store.getDraft(run_id))?.subject ?? subjectFor(run);
  const claim = await store.getClaim(run.publication_date, run.edition);
  const found = await buttondown.findBySubject(subject);

  let next: string;
  if (claim?.buttondown_email_id) next = "already_sent";
  else if (!found.ok) next = "blocked_until_buttondown_answers";
  else if (found.match) next = "record_existing_email_without_sending";
  else if (claim && !(now() - new Date(claim.claimed_at).getTime() >= CLAIM_GRACE_MS)) next = "wait_for_earlier_attempt";
  else next = "send";

  return {
    status: 200,
    body: {
      run_id,
      run_status: run.status,
      subject,
      claim: claim && {
        run_id: claim.run_id,
        claimed_at: claim.claimed_at,
        confirmed: Boolean(claim.buttondown_email_id),
        archive_url: claim.archive_url,
      },
      buttondown: found.ok ? { reachable: true, existing_email: found.match } : { reachable: false, error: found.error },
      a_send_now_would: next,
    },
  };
}
