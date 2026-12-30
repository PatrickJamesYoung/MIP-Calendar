import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { CalendarEvent } from "@/lib/types";

/**
 * One published event by its address. Shared by the layout, the page and
 * its metadata, so each request reads the event once.
 */
export const getEvent = cache(async (slug: string): Promise<CalendarEvent | null> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("*, overlay_calendar:overlay_calendars(*), event_type:event_types(*)")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  return data as CalendarEvent | null;
});
