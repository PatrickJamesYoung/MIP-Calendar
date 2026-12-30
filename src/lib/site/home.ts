import { createPublicClient } from "@/lib/supabase/public";
import { listPublishedUpdates, type UpdateListItem } from "./pages";

/**
 * Data for the homepage. Everything is read with the anonymous key, so only
 * what the public can already see on the calendar, gear and space pages can
 * appear here. A failed read leaves its section out rather than breaking
 * the page.
 */

export const HOME_TIME_ZONE = "America/New_York";

/** How far ahead "This Week in DC" looks, and how many events it lists. */
export const HOME_WEEK_DAYS = 7;
export const HOME_WEEK_LIMIT = 10;

/** The most featured events the bar under the hero steps through. */
export const HOME_FEATURED_LIMIT = 6;

export interface HomeEvent {
  id: string;
  title: string;
  slug: string;
  starts_at: string;
  all_day: boolean;
  location_text: string | null;
}

export interface HomeDay {
  /** YYYY-MM-DD in Washington time. */
  key: string;
  weekday: string;
  date: string;
  events: HomeEvent[];
}

export interface HomeGearItem {
  slug: string;
  name: string;
  suggested_contribution: number;
  unit: "per_event" | "per_day";
}

export interface HomeSpace {
  slug: string;
  name: string;
  capacity: number | null;
  suggested_contribution_per_hour: number | null;
}

/**
 * A short, varied sample of the gear library, in the order shown. Prices and
 * names come from the database; an item that is retired simply drops out.
 */
export const HOME_GEAR_SLUGS = [
  "megaphone",
  "mixer-and-wireless-mic-rig",
  "battery-generator-ecoflow",
  "sound-system-small",
  "projector-nec",
  "stage",
] as const;

function parts(iso: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: HOME_TIME_ZONE, ...options }).format(
    new Date(iso)
  );
}

/** YYYY-MM-DD for the Washington calendar day an instant falls on. */
export function homeDayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: HOME_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** "5:00 PM", or "All day". */
export function homeEventTime(event: Pick<HomeEvent, "starts_at" | "all_day">): string {
  if (event.all_day) return "All day";
  return parts(event.starts_at, { hour: "numeric", minute: "2-digit" });
}

/** "Wed, Dec 30 at 5:00 PM", or "Wed, Dec 30" for an all-day event. */
export function homeEventWhen(event: Pick<HomeEvent, "starts_at" | "all_day">): string {
  const day = `${parts(event.starts_at, { weekday: "short" })}, ${parts(event.starts_at, {
    month: "short",
    day: "numeric",
  })}`;
  return event.all_day ? day : `${day} at ${homeEventTime(event)}`;
}

/**
 * Groups events (already sorted by start time) under their Washington
 * calendar day, with all-day events first within each day.
 */
export function groupEventsByDay(events: HomeEvent[]): HomeDay[] {
  const days: HomeDay[] = [];
  for (const event of events) {
    const key = homeDayKey(event.starts_at);
    let day = days[days.length - 1];
    if (!day || day.key !== key) {
      day = {
        key,
        weekday: parts(event.starts_at, { weekday: "short" }),
        date: parts(event.starts_at, { month: "short", day: "numeric" }),
        events: [],
      };
      days.push(day);
    }
    day.events.push(event);
  }
  for (const day of days) {
    day.events = [
      ...day.events.filter((e) => e.all_day),
      ...day.events.filter((e) => !e.all_day),
    ];
  }
  return days;
}

/** "$10", "$0.50": whole dollars without cents, anything else with them. */
export function formatDollars(amount: number): string {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

/** "12 to 60" from the rooms on offer, or null when sizes are unknown. */
export function capacityRange(spaces: HomeSpace[]): string | null {
  const sizes = spaces.map((s) => s.capacity).filter((n): n is number => typeof n === "number" && n > 0);
  if (sizes.length === 0) return null;
  const min = Math.min(...sizes);
  const max = Math.max(...sizes);
  return min === max ? `${min}` : `${min} to ${max}`;
}

export interface MailchimpForm {
  action: string;
  /** Name of the hidden field Mailchimp uses to catch automated signups. */
  honeypot: string;
}

/**
 * Reads the address of a Mailchimp embedded signup form, as copied from
 * Mailchimp ("…list-manage.com/subscribe/post?u=…&id=…"). Returns null for
 * anything else, so a mistyped setting can never send addresses elsewhere.
 */
export function parseMailchimpFormAction(value: string | undefined | null): MailchimpForm | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.trim().replace(/&amp;/g, "&"));
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".list-manage.com")) return null;
  if (!url.pathname.startsWith("/subscribe/post")) return null;
  const u = url.searchParams.get("u");
  const id = url.searchParams.get("id");
  if (!u || !id || !/^[a-z0-9]+$/i.test(u) || !/^[a-z0-9]+$/i.test(id)) return null;
  return { action: url.toString(), honeypot: `b_${u}_${id}` };
}

export interface HomeData {
  days: HomeDay[];
  /**
   * Upcoming events marked as featured on the calendar, in the order set
   * there (then by start time). Empty when nothing is featured.
   */
  featured: HomeEvent[];
  /** Events in the coming week beyond the ones listed. */
  moreThisWeek: number;
  gear: HomeGearItem[];
  spaces: HomeSpace[];
  updates: UpdateListItem[];
}

export async function loadHomeData(now: Date = new Date()): Promise<HomeData> {
  const supabase = createPublicClient();
  const until = new Date(now.getTime() + HOME_WEEK_DAYS * 24 * 60 * 60 * 1000);

  const [eventsRes, featuredRes, gearRes, spacesRes, updates] = await Promise.all([
    supabase
      .from("events")
      .select(
        "id,title,slug,starts_at,all_day,location_text,overlay_calendar:overlay_calendars!inner(slug)",
        { count: "exact" }
      )
      .eq("status", "published")
      .eq("overlay_calendar.slug", "movement")
      .gte("starts_at", now.toISOString())
      .lt("starts_at", until.toISOString())
      .order("starts_at", { ascending: true })
      .limit(HOME_WEEK_LIMIT),
    // Same rule as the calendar's own Featured list: published, still to
    // come, and not past the date its feature runs out.
    supabase
      .from("events")
      .select("id,title,slug,starts_at,all_day,location_text")
      .eq("status", "published")
      .eq("is_featured", true)
      .gte("starts_at", now.toISOString())
      .or(`featured_until.is.null,featured_until.gte.${now.toISOString()}`)
      .order("featured_sort_order", { ascending: true, nullsFirst: false })
      .order("starts_at", { ascending: true })
      .limit(HOME_FEATURED_LIMIT),
    supabase
      .from("gear_items")
      .select("slug,name,suggested_contribution,unit")
      .eq("active", true)
      .in("slug", [...HOME_GEAR_SLUGS]),
    supabase
      .from("spaces")
      .select("slug,name,capacity,suggested_contribution_per_hour")
      .eq("active", true)
      .order("capacity", { ascending: true }),
    listPublishedUpdates(3).catch((error: unknown) => {
      console.error("[home] updates read failed:", error);
      return [] as UpdateListItem[];
    }),
  ]);

  if (eventsRes.error) console.error("[home] events read failed:", eventsRes.error);
  if (featuredRes.error) console.error("[home] featured events read failed:", featuredRes.error);
  if (gearRes.error) console.error("[home] gear read failed:", gearRes.error);
  if (spacesRes.error) console.error("[home] spaces read failed:", spacesRes.error);

  const toHomeEvent = (e: Record<string, unknown>): HomeEvent => ({
    id: e.id as string,
    title: (e.title as string).trim(),
    slug: e.slug as string,
    starts_at: e.starts_at as string,
    all_day: Boolean(e.all_day),
    location_text: ((e.location_text as string | null) ?? "").trim() || null,
  });
  const events: HomeEvent[] = (eventsRes.data ?? []).map(toHomeEvent);
  const featured: HomeEvent[] = (featuredRes.data ?? []).map(toHomeEvent);

  const order = new Map<string, number>(HOME_GEAR_SLUGS.map((slug, i) => [slug, i]));
  const gear: HomeGearItem[] = (gearRes.data ?? [])
    .map((g) => ({
      slug: g.slug as string,
      name: g.name as string,
      suggested_contribution: Number(g.suggested_contribution ?? 0),
      unit: (g.unit as HomeGearItem["unit"]) ?? "per_event",
    }))
    .sort((a, b) => (order.get(a.slug) ?? 99) - (order.get(b.slug) ?? 99));

  const spaces: HomeSpace[] = (spacesRes.data ?? []).map((s) => ({
    slug: s.slug as string,
    name: s.name as string,
    capacity: s.capacity === null ? null : Number(s.capacity),
    suggested_contribution_per_hour:
      s.suggested_contribution_per_hour === null ? null : Number(s.suggested_contribution_per_hour),
  }));

  return {
    days: groupEventsByDay(events),
    featured,
    moreThisWeek: Math.max(0, (eventsRes.count ?? events.length) - events.length),
    gear,
    spaces,
    updates,
  };
}
