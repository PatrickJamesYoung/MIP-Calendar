import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { CONTACT, RESOURCES_GROUP, SPACE_HREF } from "@/lib/site-nav";
import {
  HOME_TIME_ZONE,
  capacityRange,
  formatDollars,
  homeEventTime,
  homeEventWhen,
  loadHomeData,
  parseMailchimpFormAction,
} from "@/lib/site/home";
import { siteJsonLd } from "@/lib/seo/event";
import { jsonLdScript } from "@/lib/seo/site";
import { FeaturedEvents } from "./featured-events";
import { HeroMotionToggle } from "./hero-motion-toggle";
import { SignupBand } from "./signup-band";

/**
 * The homepage of the combined MIP website ("Stacked" design concept).
 *
 * Order follows what visitors come to do: see what is on, borrow gear, book
 * a room; then the reference material; then who we are.
 */

// Wording carried over from the current homepage and About page.
const VALUES: { name: string; text: string }[] = [
  {
    name: "Solidarity",
    text: "We are committed to prioritizing the needs of grassroots organizers that too often do not have access to the resources they need to facilitate their work.",
  },
  {
    name: "Sustainability",
    text: "We do not want to reproduce the violence we are committed to dismantling, so we embrace anti-oppressive principles and support sustainable organizing.",
  },
  {
    name: "Stewardship",
    text: "We take collective responsibility for maintaining the resources we share, and recognize the labor required to make change.",
  },
  {
    name: "Urgency",
    text: "We are committed to rising to moments that call for transformative work, addressing challenges head on, and responding to threats and opportunities in real time.",
  },
  {
    name: "Transformation",
    text: "We are committed to supporting transformative political, social and economic change to build a more equitable world.",
  },
];

// Which part of the hero photo to keep when it is cropped (across, down).

function Arrow() {
  return <ArrowRight className="site-arrow" size={18} strokeWidth={2.25} aria-hidden />;
}

function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: HOME_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export async function HomePage() {
  const { days, featured, moreThisWeek, gear, spaces, updates } = await loadHomeData();
  const roomSizes = capacityRange(spaces);
  const signup = parseMailchimpFormAction(process.env.MAILCHIMP_FORM_ACTION);
  // Until the Mailchimp form address is set, show the band on previews (so
  // the design can be reviewed) and leave it off the public site.
  const showSignup = signup !== null || process.env.VERCEL_ENV !== "production";

  return (
    <div className="site-page flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }}
      />
      <MipSiteHeader />
      <main className="flex-1" id="main">
        <section className="home-hero">
          {/* A collage of album photos in the chartreuse wash of the old homepage.
              Built by scripts/make_hero_collage.py in the site-plan workspace. */}
          <picture>
            <source
              media="(min-width: 700px)"
              srcSet="/site/home/hero-collage-wide.webp"
              width={2000}
              height={900}
            />
            <img
              className="home-hero-art"
              src="/site/home/hero-collage-tall.webp"
              width={900}
              height={1200}
              alt="A collage of rallies, marches, meetings and equipment from actions the Movement Infrastructure Project has supported."
              fetchPriority="high"
            />
          </picture>
          <div className="site-wrap home-hero-in">
            <h1 className="site-stack">
              <span>Shared Tools</span>
              <span>for Social</span>
              <span>Movements</span>
            </h1>
            <p className="home-lede">
              Borrow a sound system, book a room, and see what is happening this week. The
              Movement Infrastructure Project gets organizers and activists the tools they need
              to take bold action.
            </p>
            <p className="home-cta">
              <a className="site-btn site-btn-solid" href="#week">
                See This Week <Arrow />
              </a>
            </p>
          </div>
          <HeroMotionToggle />
        </section>

        {/* Leaves itself out when nothing on the calendar is featured. */}
        <FeaturedEvents
          items={featured.map((event) => ({
            id: event.id,
            title: event.title,
            href: `/e/${event.slug}`,
            when: homeEventWhen(event),
            place: event.location_text,
          }))}
        />

        <section className="home-tasks" aria-label="Start here">
          <ul className="site-wrap">
            <li>
              <Link href="/calendar">
                <h2>Find an Event</h2>
                <p>
                  Actions, meetings and trainings across DC, with Congress and Supreme Court dates
                  alongside.
                </p>
                <span className="home-go">
                  Open the Calendar <Arrow />
                </span>
              </Link>
            </li>
            <li>
              <Link href="/gear">
                <h2>Borrow Gear</h2>
                <p>
                  Sound systems, megaphones, stages, projectors, tents and marshal vests. You pick
                  it up, run it and bring it back.
                </p>
                <span className="home-go">
                  Browse the Gear <Arrow />
                </span>
              </Link>
            </li>
            <li>
              <Link href={SPACE_HREF}>
                <h2>Use Our Space</h2>
                <p>
                  {roomSizes ? `Rooms for ${roomSizes} people` : "Rooms for meetings and events"} at{" "}
                  {CONTACT.street}, on a sliding scale.
                </p>
                <span className="home-go">
                  See the Rooms <Arrow />
                </span>
              </Link>
            </li>
            <li>
              <Link href="/daybook">
                <h2>Read the Daybook</h2>
                <p>
                  The DC Daybook is our morning briefing for organizers: movement actions,
                  Congress, the courts, the White House and local government. New each weekday.
                </p>
                <span className="home-go">
                  Read Today&rsquo;s Daybook <Arrow />
                </span>
              </Link>
            </li>
          </ul>
        </section>

        <section className="home-week" id="week" aria-labelledby="week-heading">
          <div className="site-wrap">
            <div className="site-sec-head">
              <h2 className="site-hl" id="week-heading">
                This Week in DC
              </h2>
              <Link className="site-more" href="/calendar">
                See the Full Calendar <Arrow />
              </Link>
            </div>
            {days.length === 0 ? (
              <p className="home-add">
                Nothing is listed for the next seven days.{" "}
                <Link href="/calendar">Look further ahead on the calendar</Link>, or{" "}
                <Link href="/submit">submit an event</Link>.
              </p>
            ) : (
              <>
                {days.map((day) => (
                  <div className="home-day" key={day.key}>
                    <h3 className="home-date">
                      <span>{day.weekday}</span>
                      <span>{day.date}</span>
                    </h3>
                    <ul>
                      {day.events.map((event) => (
                        <li key={event.id}>
                          <span className="home-time">{homeEventTime(event)}</span>
                          <span className="home-what">
                            <Link href={`/e/${event.slug}`}>{event.title}</Link>
                            {event.location_text && (
                              <span className="home-place">{event.location_text}</span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <p className="home-add">
                  {moreThisWeek > 0 && (
                    <>
                      <Link href="/calendar">
                        {moreThisWeek} more {moreThisWeek === 1 ? "event" : "events"} this week
                      </Link>{" "}
                      on the calendar.{" "}
                    </>
                  )}
                  Running something we missed? <Link href="/submit">Submit an event</Link>.
                </p>
              </>
            )}
          </div>
        </section>

        <section className="home-gear" aria-labelledby="gear-heading">
          <div className="site-wrap home-split">
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/site/home/gear-speakers-800.webp"
                srcSet="/site/home/gear-speakers-800.webp 800w, /site/home/gear-speakers-1600.webp 1600w"
                sizes="(min-width: 900px) 50vw, 100vw"
                width={1600}
                height={1200}
                alt="Two loudspeakers on stands and a mixer rack set up on the plaza in front of the Lincoln Memorial, with a volunteer at the controls and people holding a painted banner beside them."
                loading="lazy"
                decoding="async"
              />
            </figure>
            <div>
              <h2 className="site-hl" id="gear-heading">
                Borrow Gear for Your Next Action
              </h2>
              <p>
                Our gear library is a DIY operation. You pick up the gear you need, operate it at
                your action or event, and return it yourself.
              </p>
              {gear.length > 0 && (
                <dl className="home-prices">
                  {gear.map((item) => (
                    <div key={item.slug}>
                      <dt>{item.name}</dt>
                      <dd>
                        {formatDollars(item.suggested_contribution)}{" "}
                        <span>/ {item.unit === "per_day" ? "day" : "event"}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {gear.length > 0 && (
                <p className="text-[length:var(--site-text-sm)]">
                  Suggested contributions, on a sliding scale.
                </p>
              )}
              <p>
                <Link className="site-btn site-btn-dark" href="/gear">
                  Browse All Gear <Arrow />
                </Link>
              </p>
            </div>
          </div>
        </section>

        <section className="home-space" aria-labelledby="space-heading">
          <div className="site-wrap home-split home-split-photo-last">
            <div>
              <h2 className="site-hl" id="space-heading">
                Use Our Space
              </h2>
              <p>
                We partner with Petworth United Methodist Church at {CONTACT.street}. We&rsquo;ve
                got office space and art-build and production space, and we can use the sanctuary
                and church hall for bigger events like forums, meetings, lectures and trainings.
              </p>
              {spaces.length > 0 && (
                <table className="home-rooms">
                  <thead>
                    <tr>
                      <th scope="col">Room</th>
                      <th scope="col">Fits up to</th>
                      <th scope="col">Suggested</th>
                    </tr>
                  </thead>
                  <tbody>
                    {spaces.map((space) => (
                      <tr key={space.slug}>
                        <th scope="row">{space.name.replace(/\//g, "/\u200b")}</th>
                        <td>{space.capacity ? `${space.capacity} people` : "Ask us"}</td>
                        <td>
                          {space.suggested_contribution_per_hour
                            ? `${formatDollars(space.suggested_contribution_per_hour)} / hour`
                            : "No charge"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {spaces.length > 0 && (
                <p className="site-fine">Suggested donations, on a sliding scale.</p>
              )}
              <p>
                <Link className="site-btn" href={SPACE_HREF}>
                  Request a Room <Arrow />
                </Link>
              </p>
            </div>
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="home-photo-right"
                src="/site/home/space-forum-800.webp"
                srcSet="/site/home/space-forum-800.webp 800w, /site/home/space-forum-1600.webp 1600w"
                sizes="(min-width: 900px) 50vw, 100vw"
                width={1600}
                height={1200}
                alt="A full room on wooden benches watching a five-person panel under a large projection screen, with Movement Infrastructure Project signs on the wall."
                loading="lazy"
                decoding="async"
              />
            </figure>
          </div>
        </section>

        <section className="home-res" aria-labelledby="resources-heading">
          <div className="site-wrap">
            <h2 className="site-hl" id="resources-heading">
              DC Resources
            </h2>
            <ul className="home-res-list">
              {RESOURCES_GROUP.links.map((link) => (
                <li key={link.href}>
                  {link.href.startsWith("/") ? (
                    <Link href={link.href}>{link.label}</Link>
                  ) : (
                    <a href={link.href}>
                      {link.label}
                      {link.offsite && (
                        <>
                          <ArrowUpRight size={16} strokeWidth={2.25} aria-hidden />
                          <span className="sr-only"> (another website)</span>
                        </>
                      )}
                    </a>
                  )}
                  {link.note && <span className="home-res-note">{link.note}</span>}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="home-about" aria-labelledby="about-heading">
          <div className="site-wrap">
            <h2 className="site-hl" id="about-heading">
              What We&rsquo;re About
            </h2>
            <p className="home-about-lede">
              The Movement Infrastructure Project is a grassroots initiative aimed at getting
              organizers and activists the tools and resources that they need to take bold action,
              build strong organizations and create transformative change.
            </p>
            <dl className="home-values">
              {VALUES.map((value) => (
                <div key={value.name}>
                  <dt>{value.name}</dt>
                  <dd>{value.text}</dd>
                </div>
              ))}
            </dl>
            <p className="home-about-more">
              <Link className="site-more" href="/about">
                Read More About MIP <Arrow />
              </Link>
            </p>
          </div>
        </section>

        {updates.length > 0 && (
          <section className="home-news" aria-labelledby="updates-heading">
            <div className="site-wrap">
              <div className="site-sec-head">
                <h2 className="site-hl" id="updates-heading">
                  Updates
                </h2>
                <Link className="site-more" href="/updates">
                  Read All Updates <Arrow />
                </Link>
              </div>
              <ul>
                {updates.map((update) => (
                  <li key={update.id}>
                    <time dateTime={update.published_at}>{shortDate(update.published_at)}</time>
                    <span>
                      <Link href={`/updates/${update.slug}`}>{update.title}</Link>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {showSignup && <SignupBand form={signup} />}
      </main>
      <SiteFooter />
    </div>
  );
}
