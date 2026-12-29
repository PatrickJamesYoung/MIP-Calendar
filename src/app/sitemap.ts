import type { MetadataRoute } from "next";
import { createPublicClient } from "@/lib/supabase/public";
import { isIndexableEvent } from "@/lib/seo/event";
import { absoluteUrl } from "@/lib/seo/site";
import type { OverlayCalendar } from "@/lib/types";

// Built on request so newly published events are listed right away.
export const dynamic = "force-dynamic";

const PAGE_SIZE = 1000;
const MAX_PAGES = 20;

interface SitemapRow {
  slug: string;
  title: string;
  updated_at: string;
  overlay_calendar: OverlayCalendar | OverlayCalendar[] | null;
}

/**
 * Every public page worth indexing: the calendar, its landing pages, and
 * each published event (past events stay listed as an archive). Session-day
 * markers and other repeated reference entries are left out; see
 * isIndexableEvent.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages: MetadataRoute.Sitemap = [
    { url: absoluteUrl("/calendar"), changeFrequency: "hourly", priority: 1 },
    { url: absoluteUrl("/congressional-schedule"), changeFrequency: "weekly", priority: 0.8 },
    { url: absoluteUrl("/supreme-court"), changeFrequency: "weekly", priority: 0.8 },
    { url: absoluteUrl("/subscribe"), changeFrequency: "monthly", priority: 0.5 },
    { url: absoluteUrl("/submit"), changeFrequency: "monthly", priority: 0.5 },
    { url: absoluteUrl("/gear"), changeFrequency: "weekly", priority: 0.5 },
    { url: absoluteUrl("/spaces"), changeFrequency: "weekly", priority: 0.5 },
  ];

  const supabase = createPublicClient();
  const events: MetadataRoute.Sitemap = [];

  // Supabase caps a single response at 1,000 rows, so page through.
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await supabase
      .from("events")
      .select("slug, title, updated_at, overlay_calendar:overlay_calendars(slug)")
      .eq("status", "published")
      .order("starts_at", { ascending: false })
      .order("id", { ascending: true })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

    if (error) {
      console.error("[sitemap] events fetch failed:", error);
      break;
    }
    const rows = (data ?? []) as unknown as SitemapRow[];
    for (const row of rows) {
      if (!isIndexableEvent(row)) continue;
      events.push({
        url: absoluteUrl(`/e/${row.slug}`),
        lastModified: new Date(row.updated_at),
      });
    }
    if (rows.length < PAGE_SIZE) break;
  }

  return [...staticPages, ...events];
}
