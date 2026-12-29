import { formatInTimeZone } from "date-fns-tz";
import { prepareDescription } from "@/lib/event-description";
import type { CalendarEvent, OverlayCalendar } from "@/lib/types";
import { ORG_NAME, ORG_URL, OVERLAY_LANDING_PAGES, SITE_NAME, absoluteUrl } from "./site";

const DEFAULT_TZ = "America/New_York";

/** The fields of an event that search metadata is built from. */
export type SeoEvent = Pick<
  CalendarEvent,
  | "title"
  | "slug"
  | "description"
  | "starts_at"
  | "ends_at"
  | "all_day"
  | "timezone"
  | "location_type"
  | "location_text"
  | "image_url"
  | "cost"
  | "host_org"
  | "web_link"
> & { overlay_calendar?: OverlayCalendar | OverlayCalendar[] | null };

export function overlayOf(event: {
  overlay_calendar?: OverlayCalendar | OverlayCalendar[] | null;
}): OverlayCalendar | undefined {
  const raw = event.overlay_calendar;
  // Supabase's typed joins can arrive as arrays even for to-one relationships.
  return (Array.isArray(raw) ? raw[0] : raw) ?? undefined;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function codePoint(n: number, fallback: string): string {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff
    ? String.fromCodePoint(n)
    : fallback;
}

/** Turn a stored (HTML) description into single-spaced plain text. */
export function plainText(html: string | null | undefined): string {
  if (!html) return "";
  return prepareDescription(html)
    .replace(/<(br|\/p|\/div|\/li|\/h[2-4]|\/blockquote)\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (m, hex: string) => codePoint(parseInt(hex, 16), m))
    .replace(/&#(\d+);/g, (m, dec: string) => codePoint(parseInt(dec, 10), m))
    .replace(/&([a-z]+);/gi, (m, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

/** Cut text to a maximum length on a word boundary, adding an ellipsis. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s.,;:–—-]+$/, "")}…`;
}

/** "Sat, Jan 16, 2027" in the event's own timezone. */
export function shortDate(event: Pick<SeoEvent, "starts_at" | "timezone">): string {
  return formatInTimeZone(
    new Date(event.starts_at),
    event.timezone || DEFAULT_TZ,
    "EEE, MMM d, yyyy"
  );
}

/** "Sat, Jan 16, 2027 at 7:30 PM", or just the date for all-day events. */
export function dateTimeLine(
  event: Pick<SeoEvent, "starts_at" | "timezone" | "all_day">
): string {
  const date = shortDate(event);
  if (event.all_day) return date;
  const time = formatInTimeZone(
    new Date(event.starts_at),
    event.timezone || DEFAULT_TZ,
    "h:mm a"
  );
  return `${date} at ${time}`;
}

/** Browser-tab and search-result title for an event page. */
export function eventPageTitle(event: SeoEvent): string {
  return `${event.title.trim()} — ${shortDate(event)} | ${SITE_NAME}`;
}

/** Search-result and share-preview description for an event page. */
export function eventMetaDescription(event: SeoEvent): string {
  const facts = [dateTimeLine(event)];
  if (event.location_text) facts.push(event.location_text.trim());
  let lead = `${facts.join(" · ")}.`;
  if (event.host_org) lead += ` Hosted by ${event.host_org.trim()}.`;
  const body = plainText(event.description);
  return truncate(body ? `${lead} ${body}` : lead, 200);
}

/**
 * Whether an event page should be offered to search engines.
 *
 * Reference calendars hold many near-identical entries ("House in Session"
 * on 175 different days, weekly justices' conferences, argument days with
 * no case assigned yet). Indexing each one would flood search engines with
 * thin duplicates, so those are represented by their landing page instead.
 */
export function isIndexableEvent(event: Pick<SeoEvent, "title" | "overlay_calendar">): boolean {
  const slug = overlayOf(event)?.slug;
  if (slug === "congressional") return false;
  if (slug === "scotus") return /^SCOTUS Oral Argument:\s*\S/.test(event.title);
  return true;
}

/** Path of the branded share card generated for an event. */
export function eventOgImagePath(slug: string): string {
  return `/e/${slug}/og.png`;
}

function isoStart(dateStr: string, allDay: boolean, timezone: string): string {
  return formatInTimeZone(
    new Date(dateStr),
    timezone,
    allDay ? "yyyy-MM-dd" : "yyyy-MM-dd'T'HH:mm:ssxxx"
  );
}

/**
 * Location text that names no real place ("RSVP for location", "TBA").
 * Search engines require an accurate venue, so these events get no Event
 * markup rather than a made-up address.
 */
const VAGUE_LOCATION =
  /rsvp for|to be (provided|announced|determined)|\btb[ad]\b|upon (rsvp|registration)|zip code|^hybrid$|^in[- ]person$|^washington,? d\.?c\.?$/i;

export function hasConcreteLocation(text: string | null | undefined): text is string {
  const t = (text ?? "").trim();
  return t.length >= 4 && !VAGUE_LOCATION.test(t);
}

interface PlaceJsonLd {
  "@type": "Place";
  name?: string;
  address: Record<string, string>;
}

/** Best-effort schema.org Place from the free-text location field. */
export function placeFromLocation(text: string): PlaceJsonLd {
  const clean = text.replace(/\s+/g, " ").trim();
  const parts = clean.split(",").map((p) => p.trim()).filter(Boolean);
  const startsWithNumber = /^\d/.test(clean);

  let name: string | undefined;
  let street: string | undefined;
  if (parts.length > 1 && !startsWithNumber) {
    name = parts[0];
    street = parts.slice(1).join(", ");
  } else if (startsWithNumber) {
    street = clean;
  } else {
    name = clean;
  }

  const address: Record<string, string> = { "@type": "PostalAddress" };
  if (street) address.streetAddress = street;
  if (/\bWashington\b/i.test(clean)) address.addressLocality = "Washington";
  if (/\b(DC|D\.C\.|District of Columbia)(?![\w.])/i.test(clean)) address.addressRegion = "DC";
  else {
    // Only a state in address position counts: "Virginia Ave NW" is a DC street.
    const state = clean.match(
      /(?:^|[,\s])(MD|Maryland|VA|Virginia)(?=\s*(?:,|\d{5}|US\b|USA\b|$))/
    );
    if (state) address.addressRegion = /^M/.test(state[1]) ? "MD" : "VA";
  }
  const zip = clean.match(/\b(\d{5})(?:-\d{4})?\b(?!.*\b\d{5}\b)/);
  if (zip && street) address.postalCode = zip[1];
  address.addressCountry = "US";

  return { "@type": "Place", ...(name ? { name } : {}), address };
}

function eventStatus(title: string): string {
  if (/\bcancel(l)?ed\b/i.test(title)) return "https://schema.org/EventCancelled";
  if (/\bpostponed\b/i.test(title)) return "https://schema.org/EventPostponed";
  return "https://schema.org/EventScheduled";
}

/**
 * schema.org Event markup for an event page, or null when the event is not
 * one a person can attend at a real place. Google's event results only
 * accept in-person events open to the public with an accurate venue, so
 * online-only events, holidays, and session-day markers are left out.
 */
export function eventJsonLd(event: SeoEvent): Record<string, unknown> | null {
  if (event.location_type !== "in_person" && event.location_type !== "hybrid") return null;
  if (!hasConcreteLocation(event.location_text)) return null;

  const tz = event.timezone || DEFAULT_TZ;
  const url = absoluteUrl(`/e/${event.slug}`);
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title.trim(),
    startDate: isoStart(event.starts_at, event.all_day, tz),
    eventStatus: eventStatus(event.title),
    eventAttendanceMode:
      event.location_type === "hybrid"
        ? "https://schema.org/MixedEventAttendanceMode"
        : "https://schema.org/OfflineEventAttendanceMode",
    location: placeFromLocation(event.location_text),
    url,
  };

  if (event.ends_at) {
    if (event.all_day) {
      // All-day events are stored with an exclusive end (the next midnight).
      const lastDay = isoStart(
        new Date(new Date(event.ends_at).getTime() - 1).toISOString(),
        true,
        tz
      );
      if (lastDay > (data.startDate as string)) data.endDate = lastDay;
    } else if (new Date(event.ends_at) > new Date(event.starts_at)) {
      data.endDate = isoStart(event.ends_at, false, tz);
    }
  }

  const description = plainText(event.description);
  if (description) data.description = truncate(description, 5000);

  const images = [absoluteUrl(eventOgImagePath(event.slug))];
  if (event.image_url && /^https:\/\//.test(event.image_url)) images.unshift(event.image_url);
  data.image = images;

  if (event.host_org) {
    data.organizer = { "@type": "Organization", name: event.host_org.trim() };
  }
  if (event.web_link && /^https?:\/\//.test(event.web_link)) data.sameAs = event.web_link;
  if (event.cost && /^\s*(free\b|\$0\b)/i.test(event.cost)) {
    data.isAccessibleForFree = true;
    data.offers = {
      "@type": "Offer",
      price: 0,
      priceCurrency: "USD",
      url: event.web_link && /^https?:\/\//.test(event.web_link) ? event.web_link : url,
    };
  }
  return data;
}

/** Breadcrumb trail for an event page: Calendar › (overlay page) › Event. */
export function eventBreadcrumbJsonLd(event: SeoEvent): Record<string, unknown> {
  const trail: { name: string; path: string }[] = [
    { name: "Movement Calendar", path: "/calendar" },
  ];
  const landing = OVERLAY_LANDING_PAGES[overlayOf(event)?.slug ?? ""];
  if (landing) trail.push({ name: landing.label, path: landing.path });
  trail.push({ name: event.title.trim(), path: `/e/${event.slug}` });
  return breadcrumbJsonLd(trail);
}

export function breadcrumbJsonLd(
  trail: { name: string; path: string }[]
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

/** Publisher and site identity, attached to the main calendar page. */
export function siteJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${ORG_URL}/#organization`,
        name: ORG_NAME,
        url: ORG_URL,
      },
      {
        "@type": "WebSite",
        "@id": `${absoluteUrl("/")}#website`,
        name: SITE_NAME,
        url: absoluteUrl("/calendar"),
        publisher: { "@id": `${ORG_URL}/#organization` },
      },
    ],
  };
}
