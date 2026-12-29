/**
 * Database reads for the public Daybook page.
 *
 * The daybook tables are closed to visitors (row level security, no policies),
 * so these reads use the service-role client. That is deliberate and narrow:
 * this file only ever selects the columns below, takes no visitor input except
 * a run id it produced itself, and what it returns is filtered by the rules in
 * ./public.ts before anything is shown.
 */

import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayInEt } from "./note";
import {
  publishedEditions,
  webHtml,
  WEB_START,
  type PublicDraftRow,
  type PublicEdition,
  type PublicRunRow,
} from "./public";

/** Enough for several years of editions plus re-runs. */
const MAX_RUNS = 2000;
const DRAFT_BATCH = 100;

export async function loadPublishedEditions(): Promise<PublicEdition[]> {
  const supabase = createAdminClient();
  const today = todayInEt();

  const { data: runs, error: runsError } = await supabase
    .from("daybook_runs")
    .select("id, publication_date, edition, started_at")
    .gte("publication_date", WEB_START)
    .lte("publication_date", today)
    .order("started_at", { ascending: false })
    .limit(MAX_RUNS);
  if (runsError) {
    console.error("[daybook-public] runs read failed:", runsError.message);
    return [];
  }
  if (!runs || runs.length === 0) return [];

  // Ask for drafts a batch of runs at a time so the request never gets too long.
  const ids = runs.map((r) => r.id as string);
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += DRAFT_BATCH) batches.push(ids.slice(i, i + DRAFT_BATCH));
  const results = await Promise.all(
    batches.map((batch) =>
      supabase.from("daybook_drafts").select("run_id, subject, passed:validation_report->passed").in("run_id", batch),
    ),
  );
  const drafts: PublicDraftRow[] = [];
  for (const { data, error } of results) {
    if (error) {
      console.error("[daybook-public] drafts read failed:", error.message);
      return [];
    }
    drafts.push(...((data ?? []) as PublicDraftRow[]));
  }

  return publishedEditions(runs as PublicRunRow[], drafts, today);
}

/** The edition's HTML, ready for the page, or null if it can't be shown. */
export async function loadEditionHtml(edition: PublicEdition): Promise<string | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("daybook_drafts")
    .select("rendered_html")
    .eq("run_id", edition.run_id)
    .maybeSingle();
  if (error || !data?.rendered_html) {
    console.error("[daybook-public] draft html read failed:", edition.date, error?.message ?? "no html");
    return null;
  }
  const result = webHtml(data.rendered_html as string);
  if (!result.ok) {
    console.error("[daybook-public] edition withheld from the web:", edition.date, edition.edition, result.reason);
    return null;
  }
  return result.html;
}

export type DaybookPageData = {
  editions: PublicEdition[];
  /** The edition on show, or null when nothing has been posted yet. */
  current: PublicEdition | null;
  html: string | null;
  isLatest: boolean;
};

/**
 * Everything one page needs. `date` null means "the latest edition".
 * Returns null when a specific date was asked for and has no edition to show.
 * Cached for the length of one request, so the page and its title share a read.
 */
export const loadDaybookPage = cache(async (date: string | null): Promise<DaybookPageData | null> => {
  const editions = await loadPublishedEditions();

  if (date) {
    const current = editions.find((e) => e.date === date);
    if (!current) return null;
    const html = await loadEditionHtml(current);
    if (!html) return null;
    return { editions, current, html, isLatest: editions[0] === current };
  }

  // Latest: skip past an edition that can't be shown rather than show nothing.
  for (const candidate of editions.slice(0, 3)) {
    const html = await loadEditionHtml(candidate);
    if (html) return { editions, current: candidate, html, isLatest: true };
  }
  return { editions, current: null, html: null, isLatest: true };
});
