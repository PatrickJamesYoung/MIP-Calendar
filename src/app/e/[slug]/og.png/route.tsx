import { createPublicClient } from "@/lib/supabase/public";
import { formatDateBadge } from "@/lib/utils";
import { dateTimeLine, overlayOf } from "@/lib/seo/event";
import { renderOgCard } from "@/lib/seo/og-card";
import type { CalendarEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Share-preview image for a single published event. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const supabase = createPublicClient();
  const { data } = await supabase
    .from("events")
    .select(
      "title, starts_at, all_day, timezone, location_text, overlay_calendar:overlay_calendars(*)"
    )
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  const event = data as unknown as Pick<
    CalendarEvent,
    "title" | "starts_at" | "all_day" | "timezone" | "location_text" | "overlay_calendar"
  > | null;
  if (!event) return new Response("Not found", { status: 404 });

  const overlay = overlayOf(event);
  const lines = [dateTimeLine(event)];
  if (event.location_text) lines.push(event.location_text);

  return renderOgCard({
    eyebrow: overlay?.name ?? "Movement Calendar",
    accent: overlay?.color,
    title: event.title,
    lines,
    date: formatDateBadge(event.starts_at, event.timezone || "America/New_York"),
  });
}
