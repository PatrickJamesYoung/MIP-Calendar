import Link from "next/link";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { PageContents } from "@/components/site/page-contents";
import { SitePageHead } from "@/components/site/page-shell";
import { SmartImg } from "@/components/ui/smart-img";
import { sanitizePageHtml } from "@/lib/site/html";
import { MIN_SECTIONS_FOR_CONTENTS, outlinePageHtml, titleLines } from "@/lib/site/outline";
import type { UpdateLink } from "@/lib/site/pages";
import type { PageKind } from "@/lib/site/slug";

/**
 * The public look of an editable page or update. The live routes and the
 * admin preview both render through this, so a preview is the real thing.
 *
 * Three layouts, picked from the content:
 *  - Page: the stacked title band, then the text in one readable column.
 *  - Guide: a page with three or more sections also gets an "On This Page"
 *    list, beside the text on a laptop and above it on a phone.
 *  - Update: a dated post with a plain headline and links to other updates.
 */

export interface PageViewData {
  kind: PageKind;
  title: string;
  body_html: string;
  summary: string | null;
  hero_image_url: string | null;
  hero_image_alt: string | null;
  published_at: string | null;
}

/** Stacked title lines longer than this are drawn a size smaller. */
const LONG_TITLE_LINE = 14;

const HERO_SIZES = "(min-width: 800px) 736px, 100vw";

const TIME_ZONE = "America/New_York";

export function formatPageDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

function Hero({ page }: { page: PageViewData }) {
  if (!page.hero_image_url) return null;
  return (
    <SmartImg
      src={page.hero_image_url}
      alt={page.hero_image_alt ?? ""}
      sizes={HERO_SIZES}
      priority
      className="page-hero"
    />
  );
}

function ArrowLeft() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  );
}

function ArrowRight() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

export function PageView({
  page,
  banner,
  moreUpdates,
}: {
  page: PageViewData;
  /** Shown above the header; used by the admin preview. */
  banner?: React.ReactNode;
  /** Other recent updates, linked beside an update. */
  moreUpdates?: UpdateLink[];
}) {
  const { html, sections } = outlinePageHtml(sanitizePageHtml(page.body_html));

  if (page.kind === "update") {
    const more = moreUpdates ?? [];
    return (
      <div className="site-page flex min-h-screen flex-col">
        {banner}
        <MipSiteHeader />
        <main className="flex-1">
          <div className="site-bar page-body page-body-post">
            <article className="page-main">
              <header className="post-head">
                <p className="post-meta">
                  <Link className="site-more" href="/updates">
                    <ArrowLeft /> Updates
                  </Link>
                  {page.published_at && (
                    <time className="post-date" dateTime={page.published_at}>
                      {formatPageDate(page.published_at)}
                    </time>
                  )}
                </p>
                <h1 className="post-title">{page.title}</h1>
                {page.summary && <p className="post-lede">{page.summary}</p>}
              </header>
              <Hero page={page} />
              <div className="page-prose" dangerouslySetInnerHTML={{ __html: html }} />
            </article>

            {more.length > 0 && (
              <aside className="page-side post-more" aria-labelledby="more-updates-heading">
                <h2 id="more-updates-heading" className="page-side-heading">
                  More Updates
                </h2>
                <ul>
                  {more.map((update) => (
                    <li key={update.id}>
                      <time dateTime={update.published_at}>{formatPageDate(update.published_at)}</time>
                      <Link href={`/updates/${update.slug}`}>{update.title}</Link>
                    </li>
                  ))}
                </ul>
                <Link className="site-more" href="/updates">
                  All Updates <ArrowRight />
                </Link>
              </aside>
            )}
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  const lines = titleLines(page.title);
  const showContents = sections.length >= MIN_SECTIONS_FOR_CONTENTS;
  return (
    <div className="site-page flex min-h-screen flex-col">
      {banner}
      <MipSiteHeader />
      <main className="flex-1">
        <SitePageHead
          lines={lines}
          lede={page.summary}
          long={lines.some((line) => line.length > LONG_TITLE_LINE)}
        />
        <div className={`site-bar page-body${showContents ? " page-body-guide" : ""}`}>
          {showContents && <PageContents sections={sections} />}
          <article className="page-main">
            <Hero page={page} />
            <div className="page-prose" dangerouslySetInnerHTML={{ __html: html }} />
            <p className="page-end">
              Something missing or out of date? <Link href="/contact">Tell us</Link>.
            </p>
          </article>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
