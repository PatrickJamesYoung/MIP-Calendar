import Link from "next/link";
import type { CalendarListEvent } from "@/lib/calendar-list";
import { formatDateBadge, formatTimeRange } from "@/lib/utils";
import { SmartImg } from "@/components/ui/smart-img";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";

interface FeaturedBarProps {
  events: CalendarListEvent[];
  /**
   * Level of the "Upcoming Events" heading. The iframe embed has no other
   * heading, so it stays h1 there; pages with their own h1 pass 2.
   */
  headingLevel?: 1 | 2;
}

/**
 * "Featured Actions" section — Playfair display header + poster-style card
 * grid. Inspired by Free DC's featured actions treatment, in MIP palette
 * (purple/yellow) with Playfair Display headline typography.
 *
 * Auto-hides when there are no active featured events.
 * Shows up to 6 events. Grid: 3-across on desktop, 2 on tablet, 1 on mobile.
 */
export function FeaturedBar({ events, headingLevel = 1 }: FeaturedBarProps) {
  if (events.length === 0) return null;
  const Heading = headingLevel === 1 ? "h1" : "h2";

  const featured = events.slice(0, 6);

  return (
    <section
      aria-label={NEW_SITE_ENABLED ? "Featured events" : "Featured actions"}
      className="w-full"
      style={{ backgroundColor: "var(--color-mip-white)" }}
    >
      <div
        className={NEW_SITE_ENABLED ? "site-bar pt-8 pb-8 md:pb-10" : "mx-auto px-6 pt-10 pb-8 md:pt-14 md:pb-10"}
        style={NEW_SITE_ENABLED ? undefined : { maxWidth: "var(--max-width-content)" }}
      >
        {NEW_SITE_ENABLED ? (
          <Heading className="site-hl mb-6">Featured Events</Heading>
        ) : (
        <div className="text-center mb-8 md:mb-10">
          <div className="mip-eyebrow mb-3">Movement Infrastructure Project</div>
          <Heading
            className="mip-display text-4xl md:text-6xl"
            style={{ color: "var(--color-mip-purple)" }}
          >
            Upcoming Events
          </Heading>
          <div
            className="mt-4 inline-block px-4 py-1"
            style={{
              backgroundColor: "var(--color-mip-yellow)",
              borderRadius: "9999px",
            }}
          >
            <span
              className="mip-eyebrow"
              style={{
                color: "var(--color-mip-purple)",
                letterSpacing: "0.18em",
              }}
            >
              Featured Actions
            </span>
          </div>
        </div>
        )}

        <div className="grid gap-5 md:gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 items-start">
          {featured.map((event) => (
            <FeaturedCard
              key={event.id}
              event={event}
              headingLevel={headingLevel === 1 ? 2 : 3}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function FeaturedCard({
  event,
  headingLevel,
}: {
  event: CalendarListEvent;
  headingLevel: 2 | 3;
}) {
  const CardHeading = headingLevel === 2 ? "h2" : "h3";
  const badge = formatDateBadge(event.starts_at, event.timezone);
  const time = formatTimeRange(
    event.starts_at,
    event.ends_at,
    event.all_day,
    event.timezone
  );

  return (
    <Link
      href={`/e/${event.slug}`}
      className="group block bg-mip-white overflow-hidden transition-all duration-200"
      style={{
        border: "1px solid var(--color-mip-gray-200)",
        borderRadius: "12px",
      }}
    >
      {/* Poster area with date badge overlay.
         Height follows the image's natural aspect ratio (no fixed box). */}
      <div className="relative overflow-hidden bg-mip-gray-100">
        {event.image_url ? (
          <SmartImg
            src={event.image_url}
            alt={event.title}
            sizes="(min-width: 1024px) 440px, (min-width: 640px) 50vw, 100vw"
            className="block w-full h-auto transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div
            className="w-full flex items-center justify-center px-6 py-10"
            style={{ backgroundColor: "var(--color-mip-purple)", minHeight: "200px" }}
          >
            <div
              className="mip-display text-2xl text-center"
              style={{ color: "var(--color-mip-yellow)" }}
            >
              {event.title}
            </div>
          </div>
        )}

        {/* Date badge in top-right corner (Free DC signature) */}
        <div
          className="absolute top-3 right-3 flex flex-col items-center justify-center text-center px-2.5 py-1.5"
          style={{
            backgroundColor: "var(--color-mip-white)",
            borderRadius: "8px",
            boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
            minWidth: "58px",
          }}
        >
          <div
            className="text-[10px] font-bold uppercase tracking-widest"
            style={{ color: "var(--color-mip-purple)" }}
          >
            {badge.month}
          </div>
          <div
            className="mip-display text-2xl leading-none"
            style={{ color: "var(--color-mip-purple)" }}
          >
            {badge.day}
          </div>
        </div>
      </div>

      {/* Card body */}
      <div className="p-4 md:p-5">
        <CardHeading
          className="mip-heading text-lg md:text-xl leading-tight line-clamp-2 mb-2"
          style={{ color: "var(--color-mip-black)" }}
        >
          {event.title}
        </CardHeading>
        <p
          className="text-sm font-medium"
          style={{ color: "var(--color-mip-purple)" }}
        >
          {badge.weekday}, {badge.month} {badge.day} · {time}
        </p>
        {event.location_text && (
          <p
            className="text-sm mt-1 line-clamp-1"
            style={{ color: "var(--color-mip-gray-500)" }}
          >
            {event.location_text}
          </p>
        )}
      </div>
    </Link>
  );
}
