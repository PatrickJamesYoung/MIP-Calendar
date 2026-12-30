import { createPublicClient } from "@/lib/supabase/public";
import type { RedirectSnapshot } from "./redirects";
import { pagePath, type PageKind } from "./slug";

/**
 * The site_redirects table and the list of published addresses, kept in
 * memory for a minute. After the first load a visitor never waits for a
 * refresh: the current copy is used while a new one loads.
 */

const FRESH_MS = 60_000;
const TIMEOUT_MS = 2_000;

let cached: { at: number; snapshot: RedirectSnapshot } | null = null;
let loading: Promise<RedirectSnapshot | null> | null = null;

async function load(): Promise<RedirectSnapshot | null> {
  try {
    const supabase = createPublicClient();
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const [redirects, pages] = await Promise.all([
      supabase.from("site_redirects").select("from_path,to_path").abortSignal(signal),
      supabase.from("site_pages_public").select("kind,slug").abortSignal(signal),
    ]);
    if (redirects.error) throw redirects.error;
    if (pages.error) throw pages.error;
    const snapshot: RedirectSnapshot = {
      redirects: new Map(
        redirects.data.map((r) => [r.from_path as string, r.to_path as string | null])
      ),
      published: new Set(
        pages.data.map((p) => pagePath(p.kind as PageKind, p.slug as string))
      ),
    };
    cached = { at: Date.now(), snapshot };
    return snapshot;
  } catch (error) {
    console.error("[redirects] could not load rules:", error);
    return cached?.snapshot ?? null;
  }
}

/** @param keepAlive Lets a background refresh finish after the response. */
export async function getRedirectSnapshot(
  keepAlive: (work: Promise<unknown>) => void
): Promise<RedirectSnapshot | null> {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.snapshot;
  loading ??= load().finally(() => {
    loading = null;
  });
  if (cached) {
    keepAlive(loading);
    return cached.snapshot;
  }
  return loading;
}
