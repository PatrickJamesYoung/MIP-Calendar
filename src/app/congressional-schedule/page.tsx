import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { SitePageHead } from "@/components/site/page-shell";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { createPublicClient } from "@/lib/supabase/public";
import { dayKeyInTz } from "@/lib/utils";
import { breadcrumbJsonLd } from "@/lib/seo/event";
import { landingMetadata } from "@/lib/seo/landing";
import { dayLabel, monthlySchedule } from "@/lib/seo/schedules";
import { jsonLdScript } from "@/lib/seo/site";

// Rendered per request so "today" and the next session day are always current.
export const dynamic = "force-dynamic";

const TZ = "America/New_York";
const PATH = "/congressional-schedule";
const FEED = "/calendar.ics?overlay=congressional";
const OVERLAY_SLUG = "congressional";

type Chamber = "house" | "senate";
const CHAMBERS: { key: Chamber; name: string }[] = [
  { key: "house", name: "House" },
  { key: "senate", name: "Senate" },
];

interface SessionRow {
  title: string;
  starts_at: string;
  web_link: string | null;
}

const getSchedule = cache(async () => {
  const supabase = createPublicClient();
  const today = dayKeyInTz(new Date().toISOString(), TZ);
  // From the first of the current month, so the month in progress stays whole.
  const from = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 1);

  const { data: overlay } = await supabase
    .from("overlay_calendars")
    .select("id")
    .eq("slug", OVERLAY_SLUG)
    .maybeSingle();

  let rows: SessionRow[] = [];
  if (overlay) {
    const { data, error } = await supabase
      .from("events")
      .select("title, starts_at, web_link")
      .eq("status", "published")
      .eq("overlay_calendar_id", overlay.id)
      .gte("starts_at", from.toISOString())
      .order("starts_at", { ascending: true })
      .limit(1000);
    if (error) console.error("[congressional-schedule] fetch failed:", error);
    rows = (data ?? []) as SessionRow[];
  }

  const days: Record<Chamber, string[]> = { house: [], senate: [] };
  const sources: Record<Chamber, string | null> = { house: null, senate: null };
  for (const row of rows) {
    const chamber: Chamber | null = /house/i.test(row.title)
      ? "house"
      : /senate/i.test(row.title)
        ? "senate"
        : null;
    if (!chamber) continue;
    const day = dayKeyInTz(row.starts_at, TZ);
    if (day.slice(0, 7) < today.slice(0, 7)) continue;
    days[chamber].push(day);
    if (row.web_link && /^https:\/\//.test(row.web_link)) sources[chamber] = row.web_link;
  }

  const upcoming = [...days.house, ...days.senate].filter((d) => d >= today).sort();
  const firstYear = upcoming[0]?.slice(0, 4);
  const lastYear = upcoming[upcoming.length - 1]?.slice(0, 4);
  const years = !firstYear ? "" : firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`;

  return { today, days, sources, years, months: monthlySchedule(days) };
});

export async function generateMetadata(): Promise<Metadata> {
  const { years } = await getSchedule();
  const prefix = years ? `${years} ` : "";
  return landingMetadata({
    title: `${prefix}Congressional Schedule: House and Senate Session Days | ${NEW_SITE_ENABLED ? "Movement Infrastructure Project" : "MIP Movement Calendar"}`,
    shareTitle: `${prefix}Congressional Schedule`,
    description: `Days the U.S. House and Senate are scheduled to be in session${years ? ` in ${years}` : ""}, month by month, with a calendar feed you can subscribe to. Compiled by the Movement Infrastructure Project.`,
    path: PATH,
    feed: FEED,
    card: "congressional-schedule",
  });
}

function todayLine(today: string, days: Record<Chamber, string[]>): string {
  const inSession = CHAMBERS.filter((c) => days[c.key].includes(today)).map((c) => c.name);
  const date = `${dayLabel(today)}, ${today.slice(0, 4)}`;
  if (inSession.length === 2) return `Today, ${date}, both the House and the Senate are scheduled to be in session.`;
  if (inSession.length === 1) return `Today, ${date}, the ${inSession[0]} is scheduled to be in session.`;
  return `Today, ${date}, neither chamber is scheduled to be in session.`;
}

export default async function CongressionalSchedulePage() {
  const { today, days, sources, years, months } = await getSchedule();
  const next = CHAMBERS.map((c) => ({
    ...c,
    day: days[c.key].filter((d) => d > today).sort()[0] as string | undefined,
  }));
  const linkStyle = { color: "var(--color-mip-purple)" };

  return (
    <div className="site-tool min-h-screen flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript(
            breadcrumbJsonLd([
              { name: "Movement Calendar", path: "/calendar" },
              { name: "Congressional Schedule", path: PATH },
            ])
          ),
        }}
      />
      <MipSiteHeader />

      <main className="flex-1">
        {NEW_SITE_ENABLED && <SitePageHead lines={[years ? `${years} Congressional` : "Congressional", "Schedule"]} long />}
        <div
          className={NEW_SITE_ENABLED ? "site-bar pt-8 pb-6" : "mx-auto w-full px-6 pt-10 pb-6"}
          style={NEW_SITE_ENABLED ? undefined : { maxWidth: "1000px" }}
        >
        {!NEW_SITE_ENABLED && (
          <>
            <nav aria-label="Breadcrumb" className="text-xs text-mip-gray-500 mb-4">
              <Link href="/calendar" className="underline hover:text-mip-purple">
                Movement Calendar
              </Link>{" "}
              / Congressional Schedule
            </nav>

            <h1 className="mip-heading text-3xl md:text-4xl mb-4" style={linkStyle}>
              {years ? `${years} ` : ""}Congressional Schedule
            </h1>
          </>
        )}

        <div className="space-y-4 max-w-3xl text-[16px] leading-relaxed text-mip-gray-900">
          <p>
            The days the U.S. House of Representatives and the U.S. Senate are scheduled to be in
            session, to help with planning lobby visits, actions, and campaigns around
            Congress. Session days come from the calendars published by House and Senate
            leadership. They are tentative and can change.
          </p>
          {months.length > 0 && (
            <p>
              <strong>{todayLine(today, days)}</strong>{" "}
              {next
                .filter((c) => c.day)
                .map(
                  (c) =>
                    `The next scheduled ${c.name} session day is ${dayLabel(c.day!)}, ${c.day!.slice(0, 4)}.`
                )
                .join(" ")}
            </p>
          )}
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <a
            href={FEED}
            className={
              NEW_SITE_ENABLED
                ? "site-btn site-btn-solid"
                : "inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-[15px] font-medium text-white hover:opacity-90 transition-opacity"
            }
            style={NEW_SITE_ENABLED ? undefined : { backgroundColor: "var(--color-mip-purple)" }}
          >
            <CalendarPlus className="h-4 w-4" aria-hidden />
            {NEW_SITE_ENABLED ? "Download the Schedule (.ics)" : "Download the schedule (.ics)"}
          </a>
          <Link
            href="/subscribe"
            className={
              NEW_SITE_ENABLED
                ? "site-btn"
                : "inline-flex items-center justify-center gap-2 rounded-full border-2 px-5 py-3 text-[15px] font-medium hover:bg-mip-purple hover:text-white transition-colors"
            }
            style={NEW_SITE_ENABLED ? undefined : { borderColor: "var(--color-mip-purple)", color: "var(--color-mip-purple)" }}
          >
            {NEW_SITE_ENABLED ? "Subscribe in Your Calendar App" : "Subscribe in your calendar app"}
          </Link>
        </div>

        {months.length === 0 ? (
          <p className="mt-10 text-mip-gray-700">
            No upcoming session days are listed yet. Check back when the next schedule is
            released.
          </p>
        ) : (
          <div className="mt-10 overflow-x-auto">
            <table className="w-full text-left text-[15px] border-collapse">
              <caption className="sr-only">
                House and Senate session days by month
              </caption>
              <thead>
                <tr className="border-b-2" style={{ borderColor: "var(--color-mip-purple)" }}>
                  <th scope="col" className="py-3 pr-4 mip-nav-text" style={linkStyle}>
                    Month
                  </th>
                  <th scope="col" className="py-3 pr-4 mip-nav-text" style={linkStyle}>
                    House in session
                  </th>
                  <th scope="col" className="py-3 mip-nav-text" style={linkStyle}>
                    Senate in session
                  </th>
                </tr>
              </thead>
              <tbody>
                {months.map((month) => (
                  <tr key={month.monthKey} className="border-b border-mip-gray-200 align-top">
                    <th scope="row" className="py-3 pr-4 font-semibold whitespace-nowrap">
                      {month.label}
                    </th>
                    <td className="py-3 pr-4">{month.columns.house ?? "No session days scheduled"}</td>
                    <td className="py-3">{month.columns.senate ?? "No session days scheduled"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-8 space-y-3 max-w-3xl text-sm text-mip-gray-700 leading-relaxed">
          {(sources.house || sources.senate) && (
            <p>
              Sources:{" "}
              {sources.house && (
                <a href={sources.house} className="underline" style={linkStyle} rel="noopener">
                  House calendar
                </a>
              )}
              {sources.house && sources.senate && " and "}
              {sources.senate && (
                <a href={sources.senate} className="underline" style={linkStyle} rel="noopener">
                  Senate schedule
                </a>
              )}
              .
            </p>
          )}
          <p>
            Session days also appear on the full{" "}
            <Link href="/calendar" className="underline" style={linkStyle}>
              Movement Calendar
            </Link>
            , next to DC actions and events and the{" "}
            <Link href="/supreme-court" className="underline" style={linkStyle}>
              Supreme Court argument calendar
            </Link>
            .
          </p>
        </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
