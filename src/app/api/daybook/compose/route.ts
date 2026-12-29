/**
 * POST /api/daybook/compose
 *
 * Reads all sources for a run, enforces hard-source and at-least-one-of
 * requirements, builds the briefing directly from the source payloads
 * (no LLM — see src/lib/daybook/build.ts), renders HTML, runs pre-send
 * validation, and stores everything in daybook_drafts.
 *
 * If an admin assigned a special note to this publication date
 * (daybook_notes), it is placed at the top of the email. A note that
 * exists but cannot be read or fails its checks blocks the run rather
 * than being dropped: it was written for this one date.
 *
 * Does NOT send. Sending happens in /api/daybook/send after this route
 * returns run status='rendered'.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkBearer } from "@/lib/daybook/auth";
import {
  HARD_REQUIRED_SOURCES,
  AT_LEAST_ONE_OF,
  type DaybookComposition,
  type SourceKey,
} from "@/lib/daybook/types";
import { renderEmailHtml } from "@/lib/daybook/render";
import { validateDraft } from "@/lib/daybook/validation";
import { buildComposition, type BuildOutput } from "@/lib/daybook/build";
import { noteForRun } from "@/lib/daybook/note-admin";

const Body = z.object({ run_id: z.string().uuid() });

export async function POST(req: Request) {
  const guard = checkBearer(req);
  if (guard) return guard;

  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const { run_id } = parsed.data;

  const supabase = createAdminClient();

  const { data: run, error: runErr } = await supabase
    .from("daybook_runs")
    .select("id, publication_date, edition, status")
    .eq("id", run_id)
    .single();
  if (runErr || !run) {
    return NextResponse.json({ error: "run_not_found" }, { status: 404 });
  }

  const { data: sources, error: srcErr } = await supabase
    .from("daybook_sources")
    .select("source_key, ok, payload, error")
    .eq("run_id", run_id);
  if (srcErr) {
    return NextResponse.json({ error: "db_error", detail: srcErr.message }, { status: 500 });
  }

  const bySource = new Map<SourceKey, { ok: boolean; payload: unknown }>();
  for (const s of sources ?? []) {
    bySource.set(s.source_key as SourceKey, { ok: s.ok, payload: s.payload });
  }

  // Enforce hard requirements before composing.
  for (const key of HARD_REQUIRED_SOURCES) {
    if (!bySource.get(key)?.ok) {
      await markFailed(supabase, run_id, `hard_source_failed:${key}`);
      return NextResponse.json({ error: "hard_source_failed", key }, { status: 422 });
    }
  }
  for (const group of AT_LEAST_ONE_OF) {
    if (!group.some((k) => bySource.get(k)?.ok)) {
      await markFailed(supabase, run_id, `at_least_one_of_failed:${group.join("|")}`);
      return NextResponse.json({ error: "at_least_one_of_failed", group }, { status: 422 });
    }
  }

  await supabase.from("daybook_runs").update({ status: "fetched" }).eq("id", run_id);

  // The special note for this date, if any. Matched on the exact
  // publication date only, so a note can never appear on another day.
  const noteRes = await supabase
    .from("daybook_notes")
    .select("headline, body, button_label, button_url")
    .eq("publication_date", run.publication_date)
    .maybeSingle();
  const { note, problem: noteProblem } = noteForRun(
    run.publication_date,
    noteRes.data ?? null,
    noteRes.error ? noteRes.error.message : null,
  );

  // Deterministic composition: every fetched item is copied into the
  // briefing as is. Wrapped in try/catch so an unexpected payload is
  // stored on the run row instead of bubbling up as a raw 500 that leaves
  // the run stuck at status='fetched'.
  let built: BuildOutput;
  try {
    built = buildComposition({
      publication_date: run.publication_date,
      edition: run.edition,
      sources: Object.fromEntries(bySource.entries()),
      note,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await markFailed(supabase, run_id, `composition_build_failed:${msg.slice(0, 400)}`);
    return NextResponse.json({ error: "composition_build_failed", detail: msg.slice(0, 400) }, { status: 422 });
  }
  const composition = built.composition;

  await supabase.from("daybook_runs").update({ status: "composed" }).eq("id", run_id);

  const html = renderEmailHtml(composition);
  const subject = composition.subject;

  // Pre-send validation. NEVER skip this.
  const archiveUrl = buildArchiveUrl(composition);
  const archiveResolves = await headOk(archiveUrl);
  const mip = (bySource.get("mip_calendar")?.payload ?? {}) as { items?: unknown[] };
  const sourceCount = Array.isArray(mip.items) ? mip.items.length : 0;
  const report = validateDraft({
    composition,
    html,
    subject,
    archiveUrlResolves: archiveResolves,
    movementCalendarSourceCount: sourceCount,
    sections: built.sections,
    noteProblem,
  });

  const draftUpsert = await supabase.from("daybook_drafts").upsert(
    {
      run_id,
      composed_json: composition,
      rendered_html: html,
      subject,
      validation_report: report,
      // No model is involved any more. Cleared explicitly so a re-compose
      // of an older run does not keep stale values from the upsert.
      llm_model: null,
      llm_tokens_in: null,
      llm_tokens_out: null,
    },
    { onConflict: "run_id" },
  );
  if (draftUpsert.error) {
    await markFailed(supabase, run_id, `draft_upsert_failed:${draftUpsert.error.message.slice(0, 400)}`);
    return NextResponse.json({ error: "db_error", detail: draftUpsert.error.message }, { status: 500 });
  }

  if (!report.passed) {
    await markBlocked(supabase, run_id, JSON.stringify(report.checks.filter((c) => !c.ok)));
    return NextResponse.json({ status: "blocked", report }, { status: 200 });
  }

  await supabase.from("daybook_runs").update({ status: "rendered" }).eq("id", run_id);
  return NextResponse.json({ status: "rendered", report });
}

async function markFailed(supabase: ReturnType<typeof createAdminClient>, run_id: string, error: string) {
  await supabase
    .from("daybook_runs")
    .update({ status: "failed", finished_at: new Date().toISOString(), error })
    .eq("id", run_id);
}

async function markBlocked(supabase: ReturnType<typeof createAdminClient>, run_id: string, error: string) {
  await supabase
    .from("daybook_runs")
    .update({ status: "blocked", finished_at: new Date().toISOString(), error })
    .eq("id", run_id);
}

function buildArchiveUrl(comp: DaybookComposition): string {
  // Buttondown archive URL pattern used by MIP.
  const kind = comp.edition === "weekly" ? "dc-weekly-planner" : "dc-daybook";
  return `https://buttondown.com/MovementInfrastructureProject/archive/${kind}-${comp.publication_date}/`;
}

async function headOk(_url: string): Promise<boolean> {
  // Pre-flight: at compose time the archive doesn't exist yet. We instead
  // check the publication home resolves. Real archive-URL validation happens
  // post-send in /api/daybook/send when Buttondown returns the archive_url.
  try {
    const r = await fetch("https://buttondown.com/MovementInfrastructureProject/", { method: "HEAD" });
    return r.ok;
  } catch {
    return false;
  }
}
