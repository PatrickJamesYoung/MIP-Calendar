import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { SitePageHead } from "@/components/site/page-shell";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { createPublicClient } from "@/lib/supabase/public";
import { dayKeyInTz, formatTimeRange } from "@/lib/utils";
import { breadcrumbJsonLd } from "@/lib/seo/event";
import { landingMetadata } from "@/lib/seo/landing";
import { caseName, dayLabel, docketNumber, monthLabel } from "@/lib/seo/schedules";
import { jsonLdScript } from "@/lib/seo/site";

// Rendered per request so the upcoming/argued split always reflects today.
export const dynamic = "force-dynamic";

const TZ = "America/New_York";
const PATH = "/supreme-court";
const FEED = "/calendar.ics?overlay=scotus";
const OFFICIAL_CALENDARS = "https://www.supremecourt.gov/oral_arguments/calendarsandlists.aspx";

export const metadata: Metadata = landingMetadata({
  title: NEW_SITE_ENABLED
    ? "Supreme Court Argument Calendar | Movement Infrastructure Project"
    : "Supreme Court Argument Calendar: Upcoming Oral Arguments | MIP Movement Calendar",
  shareTitle: "Supreme Court Argument Calendar",
  description:
    "Upcoming U.S. Supreme Court oral arguments with case names, dates, and docket links, plus conference days and recently argued cases. Compiled by the Movement Infrastructure Project.",
  path: PATH,
  feed: FEED,
  card: "supreme-court",
});

interface CourtRow {
  slug: string;
  title: string;
  starts_at: string;
  all_day: boolean;
  web_link: string | null;
}

interface CourtDate extends CourtRow {
  day: string;
  isArgument: boolean;
}

function weekdayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d))
  );
}

function groupByMonth(rows: CourtDate[]): { monthKey: string; rows: CourtDate[] }[] {
  const months = new Map<string, CourtDate[]>();
  for (const row of rows) {
    const key = row.day.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), row]);
  }
  return [...months.entries()].map(([monthKey, monthRows]) => ({ monthKey, rows: monthRows }));
}

function ArgumentTable({ rows, caption }: { rows: CourtDate[]; caption: string }) {
  const linkStyle = { color: "var(--color-mip-purple)" };
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[15px] border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b-2" style={{ borderColor: "var(--color-mip-purple)" }}>
            <th scope="col" className="py-2 pr-4 mip-nav-text w-40" style={linkStyle}>
              Date
            </th>
            <th scope="col" className="py-2 pr-4 mip-nav-text w-28" style={linkStyle}>
              Time (ET)
            </th>
            <th scope="col" className="py-2 pr-4 mip-nav-text" style={linkStyle}>
              Case
            </th>
            <th scope="col" className="py-2 mip-nav-text w-28" style={linkStyle}>
              Docket
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const name = caseName(row.title);
            const docket = docketNumber(row.web_link);
            return (
              <tr key={row.slug} className="border-b border-mip-gray-200 align-top">
                <td className="py-2 pr-4 whitespace-nowrap">
                  {weekdayLabel(row.day)}, {dayLabel(row.day)}
                </td>
                <td className="py-2 pr-4 whitespace-nowrap">
                  {formatTimeRange(row.starts_at, null, row.all_day, TZ)}
                </td>
                <td className="py-2 pr-4">
                  <Link href={`/e/${row.slug}`} className="underline" style={linkStyle}>
                    {name ?? "Argument day, cases to be announced"}
                  </Link>
                </td>
                <td className="py-2 whitespace-nowrap">
                  {docket && row.web_link ? (
                    <a href={row.web_link} className="underline" style={linkStyle} rel="noopener">
                      No. {docket}
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function SupremeCourtPage() {
  const supabase = createPublicClient();
  const today = dayKeyInTz(new Date().toISOString(), TZ);

  const { data: overlay } = await supabase
    .from("overlay_calendars")
    .select("id")
    .eq("slug", "scotus")
    .maybeSingle();

  let rows: CourtRow[] = [];
  if (overlay) {
    const { data, error } = await supabase
      .from("events")
      .select("slug, title, starts_at, all_day, web_link")
      .eq("status", "published")
      .eq("overlay_calendar_id", overlay.id)
      .order("starts_at", { ascending: true })
      .limit(1000);
    if (error) console.error("[supreme-court] fetch failed:", error);
    rows = (data ?? []) as CourtRow[];
  }

  const dates: CourtDate[] = rows.map((row) => ({
    ...row,
    day: dayKeyInTz(row.starts_at, TZ),
    isArgument: /^SCOTUS Oral Argument/.test(row.title),
  }));
  const upcomingArguments = dates.filter((d) => d.isArgument && d.day >= today);
  const pastArguments = dates
    .filter((d) => d.isArgument && d.day < today && caseName(d.title))
    .reverse();

  // Other Court dates (conferences and the like), grouped by what they are.
  const otherDates = new Map<string, string[]>();
  for (const d of dates) {
    if (d.isArgument || d.day < today) continue;
    const label = d.title.replace(/^SCOTUS\s+/, "");
    otherDates.set(label, [...(otherDates.get(label) ?? []), d.day]);
  }

  const linkStyle = { color: "var(--color-mip-purple)" };
  const hasUnassigned = upcomingArguments.some((d) => !caseName(d.title));

  return (
    <div className="site-tool min-h-screen flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript(
            breadcrumbJsonLd([
              { name: "Movement Calendar", path: "/calendar" },
              { name: "Supreme Court Argument Calendar", path: PATH },
            ])
          ),
        }}
      />
      <MipSiteHeader />

      <main className="flex-1">
        {NEW_SITE_ENABLED && <SitePageHead lines={["Supreme Court", "Argument Calendar"]} long />}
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
              / Supreme Court
            </nav>

            <h1 className="mip-heading text-3xl md:text-4xl mb-4" style={linkStyle}>
              Supreme Court Argument Calendar
            </h1>
          </>
        )}

        <div className="space-y-4 max-w-3xl text-[16px] leading-relaxed text-mip-gray-900">
          <p>
            Scheduled oral arguments at the Supreme Court of the United States, 1 First Street
            NE in Washington, DC, with the name of each case and a link to its docket. Dates and
            cases come from the Court&apos;s{" "}
            <a href={OFFICIAL_CALENDARS} className="underline" style={linkStyle} rel="noopener">
              argument calendars
            </a>
            .
          </p>
          {hasUnassigned && (
            <p>
              Later argument days are listed without cases until the Court releases the
              calendar for that session.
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
            {NEW_SITE_ENABLED ? "Download the Calendar (.ics)" : "Download the calendar (.ics)"}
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

        <section className="mt-10">
          <h2 className="mip-heading text-2xl mb-4" style={linkStyle}>
            Upcoming oral arguments
          </h2>
          {upcomingArguments.length === 0 ? (
            <p className="text-mip-gray-700">No upcoming arguments are listed yet.</p>
          ) : (
            <div className="space-y-8">
              {groupByMonth(upcomingArguments).map((month) => (
                <div key={month.monthKey}>
                  <h3 className="font-semibold text-lg mb-2">{monthLabel(month.monthKey)}</h3>
                  <ArgumentTable
                    rows={month.rows}
                    caption={`Oral arguments in ${monthLabel(month.monthKey)}`}
                  />
                </div>
              ))}
              <p className="text-sm text-mip-gray-700 max-w-3xl">
                When two cases are argued on the same day, the second begins after the first
                ends, so its listed time is approximate.
              </p>
            </div>
          )}
        </section>

        {otherDates.size > 0 && (
          <section className="mt-10">
            <h2 className="mip-heading text-2xl mb-4" style={linkStyle}>
              Other Court dates
            </h2>
            <dl className="space-y-3 max-w-3xl text-[15px]">
              {[...otherDates.entries()].map(([label, days]) => (
                <div key={label}>
                  <dt className="font-semibold">{label}</dt>
                  <dd className="text-mip-gray-900">
                    {days.map((d) => `${dayLabel(d)}, ${d.slice(0, 4)}`).join("; ")}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {pastArguments.length > 0 && (
          <section className="mt-10">
            <h2 className="mip-heading text-2xl mb-4" style={linkStyle}>
              Recently argued
            </h2>
            <ArgumentTable rows={pastArguments} caption="Recently argued cases" />
          </section>
        )}

        <p className="mt-8 max-w-3xl text-sm text-mip-gray-700 leading-relaxed">
          Court dates also appear on the full{" "}
          <Link href="/calendar" className="underline" style={linkStyle}>
            Movement Calendar
          </Link>
          , next to DC actions and events and the{" "}
          <Link href="/congressional-schedule" className="underline" style={linkStyle}>
            Congressional schedule
          </Link>
          .
        </p>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
