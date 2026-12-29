import Link from "next/link";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { SmartImg } from "@/components/ui/smart-img";
import { sanitizePageHtml } from "@/lib/site/html";
import type { PageKind } from "@/lib/site/slug";

/**
 * The public look of an editable page or update. The live routes and the
 * admin preview both render through this, so a preview is the real thing.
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

const TEXT_COLUMN = "46rem";

export function formatPageDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export function PageView({
  page,
  banner,
}: {
  page: PageViewData;
  /** Shown above the header; used by the admin preview. */
  banner?: React.ReactNode;
}) {
  const html = sanitizePageHtml(page.body_html);
  return (
    <div className="min-h-screen flex flex-col bg-mip-white">
      {banner}
      <MipSiteHeader />
      <main className="flex-1 w-full px-5 sm:px-6 pt-10 pb-16 md:pt-14 md:pb-20">
        <article className="mx-auto w-full" style={{ maxWidth: TEXT_COLUMN }}>
          <header className="mb-8 md:mb-10">
            {page.kind === "update" && (
              <p className="mb-3 text-sm text-mip-gray-700">
                <Link
                  href="/updates"
                  className="font-semibold underline underline-offset-4 hover:text-mip-purple"
                  style={{ color: "var(--color-mip-purple)" }}
                >
                  Updates
                </Link>
                {page.published_at && (
                  <>
                    <span aria-hidden="true" className="mx-2">
                      /
                    </span>
                    <time dateTime={page.published_at}>{formatPageDate(page.published_at)}</time>
                  </>
                )}
              </p>
            )}
            <h1
              className="mip-heading text-[2rem] leading-[1.1] sm:text-[2.5rem] md:text-[3rem]"
              style={{ color: "var(--color-mip-purple)", textWrap: "balance" }}
            >
              {page.title}
            </h1>
            {page.summary && (
              <p className="mt-4 text-lg md:text-xl leading-relaxed text-mip-gray-700">
                {page.summary}
              </p>
            )}
          </header>

          {page.hero_image_url && (
            <SmartImg
              src={page.hero_image_url}
              alt={page.hero_image_alt ?? ""}
              sizes="(min-width: 800px) 736px, 100vw"
              priority
              className="mb-8 md:mb-10 block w-full h-auto"
              style={{
                borderRadius: "var(--radius-button)",
                aspectRatio: "16 / 9",
                objectFit: "cover",
                backgroundColor: "var(--color-mip-gray-100)",
              }}
            />
          )}

          <div className="page-prose" dangerouslySetInnerHTML={{ __html: html }} />
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
