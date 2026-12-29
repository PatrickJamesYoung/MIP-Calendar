/**
 * /api/daybook/send
 *
 * POST  Final step. Sends a rendered, validated run through Buttondown,
 *       at most once per (publication_date, edition). The decision logic
 *       and its rules live in `src/lib/daybook/send.ts`.
 * GET   ?run_id=…  Read-only report of what a send would do right now.
 *       Changes nothing and sends nothing.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkBearer } from "@/lib/daybook/auth";
import { buildSubject } from "@/lib/daybook/build";
import { buttondownClient } from "@/lib/daybook/buttondown";
import { sendPreflight, sendRun, type Claim, type SendStore } from "@/lib/daybook/send";
import type { DaybookEdition } from "@/lib/daybook/types";

export const maxDuration = 60;

const Body = z.object({ run_id: z.string().uuid() });
const CLAIM_COLUMNS = "id, run_id, buttondown_email_id, archive_url, sent_at";

type ClaimRow = { id: string; run_id: string; buttondown_email_id: string | null; archive_url: string | null; sent_at: string };
const toClaim = (r: ClaimRow): Claim => ({
  id: r.id,
  run_id: r.run_id,
  buttondown_email_id: r.buttondown_email_id,
  archive_url: r.archive_url,
  claimed_at: r.sent_at,
});

/** Every method throws on a database error, so a failure is never read as "no row". */
function supabaseStore(): SendStore {
  const supabase = createAdminClient();
  const fail = (what: string, message: string): never => {
    throw new Error(`${what}: ${message}`);
  };

  return {
    async getRun(run_id) {
      const { data, error } = await supabase
        .from("daybook_runs")
        .select("id, publication_date, edition, status")
        .eq("id", run_id)
        .maybeSingle();
      if (error) fail("getRun", error.message);
      return data;
    },

    async getDraft(run_id) {
      const { data, error } = await supabase
        .from("daybook_drafts")
        .select("rendered_html, subject, validation_report")
        .eq("run_id", run_id)
        .maybeSingle();
      if (error) fail("getDraft", error.message);
      if (!data) return null;
      return {
        subject: data.subject,
        rendered_html: data.rendered_html,
        passed: (data.validation_report as { passed?: boolean } | null)?.passed === true,
      };
    },

    async claim(run) {
      const { data, error } = await supabase
        .from("daybook_sends")
        .insert({ run_id: run.id, publication_date: run.publication_date, edition: run.edition })
        .select(CLAIM_COLUMNS)
        .single();
      // Unique violation: a claim already exists for this date and edition.
      if (error?.code === "23505") return null;
      if (error || !data) fail("claim", error?.message ?? "no row returned");
      return toClaim(data as ClaimRow);
    },

    async getClaim(publication_date, edition) {
      const { data, error } = await supabase
        .from("daybook_sends")
        .select(CLAIM_COLUMNS)
        .eq("publication_date", publication_date)
        .eq("edition", edition)
        .maybeSingle();
      if (error) fail("getClaim", error.message);
      return data ? toClaim(data as ClaimRow) : null;
    },

    async takeOver(claim, run_id, claimedBefore) {
      // Setting sent_at to now makes the same update fail for anyone else.
      const { data, error } = await supabase
        .from("daybook_sends")
        .update({ run_id, sent_at: new Date().toISOString() })
        .eq("id", claim.id)
        .eq("run_id", claim.run_id)
        .lt("sent_at", claimedBefore)
        .is("buttondown_email_id", null)
        .select("id");
      if (error) fail("takeOver", error.message);
      return (data ?? []).length === 1;
    },

    async release(claim_id) {
      const { error } = await supabase
        .from("daybook_sends")
        .delete()
        .eq("id", claim_id)
        .is("buttondown_email_id", null);
      if (error) fail("release", error.message);
    },

    async recordEmail(claim_id, email) {
      const { data, error } = await supabase
        .from("daybook_sends")
        .update({ buttondown_email_id: email.id, archive_url: email.absolute_url })
        .eq("id", claim_id)
        .select("id");
      if (error) fail("recordEmail", error.message);
      if ((data ?? []).length !== 1) fail("recordEmail", "claim row not found");
    },

    async markRun(run_id, status, error_text) {
      const { error } = await supabase
        .from("daybook_runs")
        .update({ status, error: error_text, finished_at: new Date().toISOString() })
        .eq("id", run_id);
      if (error) fail("markRun", error.message);
    },
  };
}

export async function POST(req: Request) {
  const guard = checkBearer(req);
  if (guard) return guard;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  try {
    const res = await sendRun(parsed.data.run_id, supabaseStore(), buttondownClient());
    return NextResponse.json(res.body, { status: res.status });
  } catch (e) {
    // A database write failed part-way. Any claim is left in place, so the
    // next attempt checks Buttondown before it can send.
    console.error("[daybook/send]", e);
    return NextResponse.json({ error: "db_error", detail: (e as Error).message }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const guard = checkBearer(req);
  if (guard) return guard;

  const parsed = Body.safeParse({ run_id: new URL(req.url).searchParams.get("run_id") });
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  try {
    const res = await sendPreflight(
      parsed.data.run_id,
      (run) => buildSubject(run.publication_date, run.edition as DaybookEdition),
      supabaseStore(),
      buttondownClient(),
    );
    return NextResponse.json(res.body, { status: res.status });
  } catch (e) {
    console.error("[daybook/send preflight]", e);
    return NextResponse.json({ error: "db_error", detail: (e as Error).message }, { status: 500 });
  }
}
