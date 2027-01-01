import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { SitePageHead } from "@/components/site/page-shell";
import { createPublicClient } from "@/lib/supabase/public";
import { CAL_TZ, timeLabel, ymdKey } from "@/lib/calendar-utils";
import { weekWindow } from "@/lib/site/this-week";
import styles from "./week.module.css";

export const dynamic = "force-dynamic";
const lede = "Actions and movement events in DC this week";
const title = "This Week | DC Protests, Rallies and Movement Events | Movement Infrastructure Project";
const description = "Find protests, rallies, marches, trainings and community events in Washington, DC today, tomorrow and this weekend.";
export const metadata: Metadata = {
  title, description, alternates: { canonical: "/this-week" },
  openGraph: { title, description, url: "/this-week", images: ["/og/calendar.png"] },
};

export default async function ThisWeek() {
  const now = new Date();
  const { days, start, end, weekend } = weekWindow(now);
  const { data, error } = await createPublicClient()
    .from("events")
    .select("id,title,slug,starts_at,ends_at,all_day,host_org,location_type,location_text,overlay_calendar:overlay_calendars!inner(slug)")
    .eq("status", "published")
    .eq("overlay_calendar.slug", "movement")
    .gte("starts_at", start).lt("starts_at", end)
    .order("starts_at").order("title");
  if (error) console.error("[this-week] events fetch failed:", error.message);
  const events = (data ?? []).filter(e => e.all_day || !e.ends_at || Date.parse(e.ends_at) > now.getTime());
  const schedule = days.map(day => ({
    ...day, rows: events.filter(e => ymdKey(new Date(e.starts_at)) === day.key),
  }));
  return (
    <div className="site-tool min-h-screen flex flex-col">
      <MipSiteHeader />
      <SitePageHead lines={["This Week"]} lede={lede} />
      <main className={styles.week}>
        {!error && <nav aria-label="Jump to day" className={styles.nav}>
          <div className="site-bar">
            <a href={"#day-" + days[0].key}>Today</a>
            <a href={"#day-" + days[1].key}>Tomorrow</a>
            <a href={"#day-" + weekend}>This weekend</a>
            <Link href="/calendar">Full calendar →</Link>
          </div>
        </nav>}
        <div className={"site-bar " + styles.grid}>
          <div>
            {error ? <p role="alert">We couldn’t load this week’s events. Please try again or check the <Link href="/calendar">full calendar</Link>.</p> :
              schedule.map(({ key, label, date, rows }, i) => {
                const next = schedule.slice(i + 1).find(day => day.rows.length);
                return (
                  <section key={key} id={"day-" + key} className={styles.day}>
                    <h2>{label || date}{label && <time dateTime={key}>{date}</time>}</h2>
                    {!rows.length && <p>No events listed. {next && <a href={"#day-" + next.key}>Next up: {next.date} ↓</a>}</p>}
                    {rows.map(e => {
                      const location = e.location_type === "online" ? "Online" : e.location_text;
                      return (
                        <Link key={e.id} href={"/e/" + e.slug} className={styles.event}>
                          <div className={styles.when}>
                            <time dateTime={e.starts_at}>{e.all_day ? "All day" : timeLabel(e.starts_at)}</time>
                            {!e.all_day && e.ends_at && (
                              <time dateTime={e.ends_at}>
                                to {timeLabel(e.ends_at)}
                                {ymdKey(new Date(e.ends_at)) !== key && " " + new Date(e.ends_at).toLocaleDateString("en-US", {
                                  timeZone: CAL_TZ, month: "short", day: "numeric",
                                })}
                              </time>
                            )}
                          </div>
                          <div className={styles.details}>
                            <h3>{e.title}</h3>
                            {location && <p><MapPin size={16} aria-hidden />{location}</p>}
                            {e.host_org && <small>{e.host_org}</small>}
                          </div>
                          <ArrowRight size={21} aria-hidden />
                        </Link>
                      );
                    })}
                  </section>
                );
              })}
            <Link className="site-btn site-btn-solid" href="/calendar">Full Movement Calendar →</Link>
          </div>
          <aside>
            <div className={styles.subscribe}>
              <h2>Follow the calendar</h2>
              <p>Get new events automatically in Google or Apple Calendar.</p>
              <Link className="site-btn site-btn-solid" href="/subscribe">Subscribe →</Link>
            </div>
            <h2>Before you go</h2>
            <Link href="/know-your-rights">Know your rights →</Link>
            <Link href="/guide-to-permitting-actions-in-dc">Plan a protest in DC →</Link>
            <Link href="/submit">Submit an event →</Link>
            <p>All times Eastern. Confirm details with the organizer before heading out. Unless noted, MIP does not organize or endorse listed events.</p>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
