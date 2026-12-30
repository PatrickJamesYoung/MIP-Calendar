import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, PenLine } from "lucide-react";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { CalendarShell } from "@/components/calendar-shell";
import { createClient } from "@/lib/supabase/server";
import { siteJsonLd } from "@/lib/seo/event";
import { SITE_NAME, jsonLdScript } from "@/lib/seo/site";
import { NEW_SITE_ENABLED, SUBMISSION_GUIDELINES_HREF } from "@/lib/site-nav";
import { SitePageHead, wrapProps } from "@/components/site/page-shell";
import type { CalendarEvent, OverlayCalendar } from "@/lib/types";

export const dynamic = "force-dynamic";

const DESCRIPTION =
  "Actions, rallies, trainings, and community events in Washington, DC, alongside the Congressional schedule, Supreme Court argument calendar, and other key political dates. Compiled by the Movement Infrastructure Project.";

export const metadata: Metadata = {
  // The new site ends every page title the same way; the live title is
  // left exactly as it was.
  title: NEW_SITE_ENABLED
    ? "Movement Calendar: DC Actions and Events | Movement Infrastructure Project"
    : "Movement Calendar: DC Actions and Events — Movement Infrastructure Project",
  description: DESCRIPTION,
  alternates: {
    // View and date query strings are the same page; credit them to /calendar.
    canonical: "/calendar",
    types: { "text/calendar": "/calendar.ics" },
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: "MIP Movement Calendar",
    description: DESCRIPTION,
    url: "/calendar",
    images: [{ url: "/og/calendar.png", width: 1200, height: 630, alt: "MIP Movement Calendar" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "MIP Movement Calendar",
    description: DESCRIPTION,
    images: ["/og/calendar.png"],
  },
};

export default async function CalendarPage() {
  const supabase = await createClient();

  const startWindow = new Date();
  startWindow.setDate(startWindow.getDate() - 60);
  const endWindow = new Date();
  endWindow.setFullYear(endWindow.getFullYear() + 1);

  const [{ data: overlays, error: overlaysError }, { data: events, error: eventsError }] = await Promise.all([
    supabase.from("overlay_calendars").select("*").order("sort_order"),
    supabase
      .from("events")
      .select(
        "*, overlay_calendar:overlay_calendars(*), event_type:event_types(*)"
      )
      .eq("status", "published")
      .gte("starts_at", startWindow.toISOString())
      .lte("starts_at", endWindow.toISOString())
      .order("starts_at", { ascending: true })
      .limit(2000),
  ]);

  // Fail loudly to the console on real errors so we can spot them in Vercel
  // logs. Public users see the empty state below, not fake sample events.
  if (overlaysError) console.error("[calendar] overlays fetch failed:", overlaysError);
  if (eventsError) console.error("[calendar] events fetch failed:", eventsError);

  // The calendar views never show descriptions, so leave them out of the data
  // sent to the browser; they only add weight to an already large page.
  const displayEvents = ((events ?? []) as CalendarEvent[]).map((e) => ({
    ...e,
    description: null,
  }));
  const displayOverlays = (overlays ?? []) as OverlayCalendar[];

  return (
    <div className="site-tool min-h-screen flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }}
      />
      <MipSiteHeader />

      {/* Intro copy — mirrors the intro on movementinfrastructureproject.org/calendar */}
      {NEW_SITE_ENABLED && (
        <SitePageHead id="calendar-title" lines={["Movement", "Calendar"]}>
          <Link href="/subscribe" className="site-btn site-btn-solid">
            <CalendarPlus className="h-4 w-4" aria-hidden />
            Subscribe to the Calendar
          </Link>
          <Link href="/submit" className="site-btn">
            <PenLine className="h-4 w-4" aria-hidden />
            Submit an Event
          </Link>
        </SitePageHead>
      )}
      <section
        aria-labelledby="calendar-title"
        {...wrapProps("1200px", NEW_SITE_ENABLED ? "pt-8 pb-2" : "pt-10 pb-6")}
      >
        {!NEW_SITE_ENABLED && (
          <h1 id="calendar-title" className="mip-heading text-3xl md:text-4xl mb-4" style={{ color: "var(--color-mip-purple)" }}>
            Movement Calendar
          </h1>
        )}
        <div className="space-y-4 max-w-3xl text-[16px] leading-relaxed text-mip-gray-900">
          {NEW_SITE_ENABLED ? (
            <>
              <p>
                This movement calendar is a resource for our community, to help
                people find ways to plug into actions and events, support
                organizers in getting the word out about their actions and compile
                important dates in our political and economic landscape to help
                with planning and strategy development. Events on the calendar
                were compiled from social media, email blasts and community
                submissions.{" "}
                <strong>
                  Unless it&apos;s otherwise stated, the Movement Infrastructure
                  Project did not organize these actions or events and including
                  them here is not an endorsement of these events.
                </strong>
              </p>
              <p>
                Know about an action or event that should be on the calendar? Read the{" "}
                <a
                  href={SUBMISSION_GUIDELINES_HREF}
                  className="underline hover:text-mip-purple"
                  style={{ color: "var(--color-mip-purple)" }}
                >
                  submission guidelines
                </a>{" "}
                and{" "}
                <Link
                  href="/submit"
                  className="underline hover:text-mip-purple"
                  style={{ color: "var(--color-mip-purple)" }}
                >
                  submit it
                </Link>
                .
              </p>
            </>
          ) : (
            <>
              <p>
                This movement calendar is a resources for our community, to help
                people find ways to plug into actions and events, support
                organizers in getting the word out about their actions and compile
                important dates in our political and economic landscape to help
                with planning and strategy development. Events on the calendar
                were compiled from social media, email blasts and community
                submissions.{" "}
                <strong>
                  Unless it&apos;s otherwise stated, the Movement Infrastructure
                  Project did not organize these actions or events and including
                  them here is not an endorsement of these events.
                </strong>
              </p>
              <p>
                Know about an action or event that should be included in the
                calendar? Click here to read the{" "}
                <a
                  href={SUBMISSION_GUIDELINES_HREF}
                  // Another site until the new site is on, so it opens in a new tab.
                  {...(NEW_SITE_ENABLED ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                  className="underline hover:text-mip-purple"
                  style={{ color: "var(--color-mip-purple)" }}
                >
                  submission guidelines
                </a>{" "}
                and{" "}
                <Link
                  href="/submit"
                  className="underline hover:text-mip-purple"
                  style={{ color: "var(--color-mip-purple)" }}
                >
                  add it below
                </Link>
                !
              </p>
            </>
          )}
          <p>
            Looking for a specific schedule? See the{" "}
            <Link
              href="/congressional-schedule"
              className="underline hover:text-mip-purple"
              style={{ color: "var(--color-mip-purple)" }}
            >
              Congressional schedule
            </Link>{" "}
            or the{" "}
            <Link
              href="/supreme-court"
              className="underline hover:text-mip-purple"
              style={{ color: "var(--color-mip-purple)" }}
            >
              Supreme Court argument calendar
            </Link>
            .
          </p>
        </div>
      </section>

      {/* Conspicuous action bar — subscribe + submit, above the calendar.
          On the new site these buttons sit in the title band instead. */}
      {!NEW_SITE_ENABLED && (
        <section
          aria-label="Subscribe or submit an event"
          className="mx-auto w-full px-6 pb-6"
          style={{ maxWidth: "1200px" }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
            <Link
              href="/subscribe"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-mip-purple px-5 py-3 text-[15px] font-medium text-white hover:opacity-90 transition-opacity"
              style={{ backgroundColor: "var(--color-mip-purple)" }}
            >
              <CalendarPlus className="h-4 w-4" aria-hidden />
              Subscribe to calendar
            </Link>
            <Link
              href="/submit"
              className="inline-flex items-center justify-center gap-2 rounded-full border-2 px-5 py-3 text-[15px] font-medium hover:bg-mip-purple hover:text-white transition-colors"
              style={{
                borderColor: "var(--color-mip-purple)",
                color: "var(--color-mip-purple)",
              }}
            >
              <PenLine className="h-4 w-4" aria-hidden />
              Submit an event
            </Link>
          </div>
        </section>
      )}

      <CalendarShell
        events={displayEvents}
        overlays={displayOverlays}
        featuredHeadingLevel={2}
      />
      <SiteFooter />
    </div>
  );
}
