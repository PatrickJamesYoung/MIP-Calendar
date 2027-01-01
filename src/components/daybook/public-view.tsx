import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { SitePageHead } from "@/components/site/page-shell";
import type { DaybookPageData } from "@/lib/daybook/public-data";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import {
  editionHeading,
  editionName,
  groupByMonth,
  shortDate,
  SIGNUP_URL,
  type PublicEdition,
} from "@/lib/daybook/public";

/**
 * The public Daybook: the latest (or a chosen) edition, a sign-up button and
 * the archive. Used by /daybook and, without the page title, by /embed/daybook.
 *
 * With the new site switched on it follows the MIP style guide (December
 * 2026) the way the other pages do: the stacked title on the chartreuse band,
 * Royal Violet headlines in Title Case, pill buttons and the Pale Tint side
 * column. Otherwise it keeps the look it had.
 */
const LEDE =
  "A morning briefing for organizers in Washington, DC: movement actions and events, Congress, the courts, the White House and local government. New each weekday morning, with a Weekly Planner on Sundays.";

export function DaybookPublicView({
  data,
  basePath,
  embedded = false,
}: {
  data: DaybookPageData;
  /** "/daybook" or "/embed/daybook"; archive links stay inside it. */
  basePath: string;
  embedded?: boolean;
}) {
  const { editions, current, html, isLatest } = data;

  if (NEW_SITE_ENABLED) {
    return (
      <>
        {!embedded && (
          <SitePageHead lines={["DC", "Daybook"]} lede={LEDE}>
            <SignupButton variant="solid" />
          </SitePageHead>
        )}
        <div className="site-bar daybook-body">
          {/* The archive sits beside the edition on wide screens and below it
              on narrow ones, where this link jumps to it. */}
          <div className={`daybook-jump${embedded ? "" : " daybook-jump-narrow"}`}>
            {embedded && <SignupButton />}
            <a href="#archive" className="site-more daybook-jump-narrow">
              Browse the Archive
            </a>
          </div>

          <div className="daybook-grid">
            <main className="min-w-0">
              {current && html ? (
                <article aria-labelledby="edition-heading">
                  <div className="mb-4">
                    {!isLatest && (
                      <Link href={basePath} className="site-more mb-1">
                        <ArrowLeft className="h-4 w-4" aria-hidden />
                        Latest Update
                      </Link>
                    )}
                    <div className="daybook-label">
                      {isLatest ? "Latest Update" : "From the Archive"} · {editionName(current.edition)}
                    </div>
                    <h2 id="edition-heading" className="site-hl mt-1">
                      {editionHeading(current)}
                    </h2>
                  </div>
                  {/* The stored edition, checked against an allowlist in lib/daybook/public.ts. */}
                  <div className="daybook-edition daybook-frame" dangerouslySetInnerHTML={{ __html: html }} />
                  <div className="daybook-signup">
                    <h3>Want the Daybook in Your Inbox?</h3>
                    <SignupButton />
                  </div>
                </article>
              ) : (
                <div className="daybook-signup">
                  <h2 className="site-hl">The First Update is on its Way</h2>
                  <p>New updates are posted here each weekday morning. Sign up to get them by email.</p>
                  {!embedded && <SignupButton />}
                </div>
              )}
            </main>

            <aside id="archive" aria-labelledby="archive-heading" className="page-side daybook-archive scroll-mt-6">
              <h2 id="archive-heading" className="page-side-heading">
                Archive
              </h2>
              {editions.length === 0 ? (
                <p className="site-fine mt-2">Past updates will be listed here.</p>
              ) : (
                <nav aria-label="Past updates">
                  {groupByMonth(editions).map((m, i, months) => (
                    <details
                      key={m.month}
                      open={i < 2 || i === months.findIndex((x) => x.items.some((e) => e === current))}
                    >
                      <summary>{m.month}</summary>
                      <ul>
                        {m.items.map((e) => (
                          <li key={`${e.date}-${e.edition}`}>
                            <Link href={`${basePath}/${e.date}`} aria-current={e === current ? "page" : undefined}>
                              {shortDate(e.date)}
                              {e.edition === "weekly" && <span>Weekly Planner</span>}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </nav>
              )}
            </aside>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="mx-auto w-full px-4 sm:px-6 pb-12" style={{ maxWidth: "1040px" }}>
      {!embedded && (
        <header className="pt-10 pb-2">
          <h1 className="mip-heading text-3xl md:text-4xl mb-4" style={{ color: "var(--color-mip-purple)" }}>
            DC Daybook
          </h1>
          <p className="max-w-2xl text-[16px] leading-relaxed text-mip-gray-900">
            A morning briefing for organizers in Washington, DC: movement actions and events, Congress, the
            courts, the White House and local government. New each weekday morning, with a Weekly Planner on
            Sundays.
          </p>
        </header>
      )}

      <div className={`flex flex-col gap-3 sm:flex-row sm:items-center ${embedded ? "pt-4" : "pt-5"} pb-6`}>
        <SignupButton />
        <a
          href="#archive"
          className="inline-flex items-center justify-center rounded-full border-2 px-5 py-3 text-[15px] font-medium transition-colors hover:bg-mip-purple hover:text-white lg:hidden"
          style={{ borderColor: "var(--color-mip-purple)", color: "var(--color-mip-purple)" }}
        >
          Browse the archive
        </a>
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_240px]">
        <main className="min-w-0">
          {current && html ? (
            <article aria-labelledby="edition-heading">
              <div className="mb-4">
                {!isLatest && (
                  <Link
                    href={basePath}
                    className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium underline"
                    style={{ color: "var(--color-mip-purple)" }}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                    Latest update
                  </Link>
                )}
                <div className="mip-eyebrow">
                  {isLatest ? "Latest update" : "From the archive"} · {editionName(current.edition)}
                </div>
                <h2 id="edition-heading" className="mip-heading mt-1 text-2xl md:text-[28px] text-mip-gray-900">
                  {editionHeading(current)}
                </h2>
              </div>
              {/* The stored edition, checked against an allowlist in lib/daybook/public.ts. */}
              <div
                className="daybook-edition overflow-hidden rounded-lg border border-mip-gray-200"
                dangerouslySetInnerHTML={{ __html: html }}
              />
              <div className="mt-6 rounded-lg border border-mip-gray-200 bg-mip-gray-50 p-5">
                <p className="mb-3 text-[15px] font-medium text-mip-gray-900">
                  Want the Daybook in your inbox?
                </p>
                <SignupButton />
              </div>
            </article>
          ) : (
            <div className="rounded-lg border border-mip-gray-200 bg-mip-gray-50 p-8 text-center">
              <h2 className="mip-heading text-xl text-mip-gray-900">The first update is on its way</h2>
              <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-mip-gray-700">
                New updates are posted here each weekday morning. Sign up to get them by email.
              </p>
            </div>
          )}
        </main>

        <aside id="archive" aria-labelledby="archive-heading" className="scroll-mt-6">
          <h2 id="archive-heading" className="mip-heading mb-3 text-xl text-mip-gray-900">
            Archive
          </h2>
          {editions.length === 0 ? (
            <p className="text-sm leading-relaxed text-mip-gray-700">Past updates will be listed here.</p>
          ) : (
            <Archive editions={editions} current={current} basePath={basePath} />
          )}
        </aside>
      </div>
    </div>
  );
}

function SignupButton({ variant }: { variant?: "solid" }) {
  if (NEW_SITE_ENABLED) {
    // Pill buttons from the style guide: Royal Violet with a white label on
    // the chartreuse title band, chartreuse with a violet outline elsewhere.
    return (
      <a
        href={SIGNUP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={variant === "solid" ? "site-btn site-btn-solid" : "site-btn"}
      >
        <Mail className="h-4 w-4" aria-hidden />
        Get the Daybook by Email
      </a>
    );
  }
  return (
    <a
      href={SIGNUP_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-[15px] font-medium text-white transition-opacity hover:opacity-90"
      style={{ backgroundColor: "var(--color-mip-purple)" }}
    >
      <Mail className="h-4 w-4" aria-hidden />
      Get the Daybook by email
    </a>
  );
}

function Archive({
  editions,
  current,
  basePath,
}: {
  editions: PublicEdition[];
  current: PublicEdition | null;
  basePath: string;
}) {
  const months = groupByMonth(editions);
  const currentMonth = months.findIndex((m) => m.items.some((e) => e === current));
  return (
    <nav aria-label="Past updates" className="space-y-2">
      {months.map((m, i) => (
        <details key={m.month} open={i < 2 || i === currentMonth} className="group">
          <summary className="mip-eyebrow cursor-pointer select-none py-1.5">{m.month}</summary>
          <ul className="mb-2 border-l border-mip-gray-200">
            {m.items.map((e) => {
              const active = e === current;
              const href = `${basePath}/${e.date}`;
              return (
                <li key={`${e.date}-${e.edition}`}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`-ml-px block border-l-2 py-1.5 pl-3 text-sm leading-snug hover:underline ${
                      active ? "font-semibold" : "border-transparent text-mip-gray-700"
                    }`}
                    style={active ? { borderColor: "var(--color-mip-purple)", color: "var(--color-mip-purple)" } : undefined}
                  >
                    {shortDate(e.date)}
                    {e.edition === "weekly" && (
                      <span className="mt-0.5 block text-xs font-normal text-mip-gray-500">Weekly Planner</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </details>
      ))}
    </nav>
  );
}
