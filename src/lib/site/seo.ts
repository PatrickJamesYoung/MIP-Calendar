import type { Metadata } from "next";
import { ORG_NAME, absoluteUrl } from "@/lib/seo/site";
import { pageTextExcerpt } from "./html";
import { pagePath, type PageKind } from "./slug";

/**
 * Search and share details for an editable page or update.
 *
 * Editors can set a search title and description; when they have not, the
 * page title and summary (or the opening words of the page) are used, so
 * every page has both without extra work.
 */

interface SeoPage {
  kind: PageKind;
  slug: string;
  title: string;
  body_html: string;
  summary: string | null;
  seo_title: string | null;
  seo_description: string | null;
  hero_image_url: string | null;
  hero_image_alt: string | null;
  published_at: string;
  updated_at: string;
  noindex: boolean;
}

export function pageDescription(page: Pick<SeoPage, "seo_description" | "summary" | "body_html">): string {
  return page.seo_description || page.summary || pageTextExcerpt(page.body_html, 160);
}

export function pageMetadata(page: SeoPage): Metadata {
  const path = pagePath(page.kind, page.slug);
  const shareTitle = page.seo_title || page.title;
  const description = pageDescription(page);
  const images = page.hero_image_url
    ? [{ url: page.hero_image_url, alt: page.hero_image_alt ?? "" }]
    : undefined;
  return {
    title: `${shareTitle} | ${ORG_NAME}`,
    description: description || undefined,
    alternates: { canonical: path },
    robots: page.noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      type: page.kind === "update" ? "article" : "website",
      siteName: ORG_NAME,
      title: shareTitle,
      description: description || undefined,
      url: path,
      images,
      ...(page.kind === "update"
        ? { publishedTime: page.published_at, modifiedTime: page.updated_at }
        : {}),
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title: shareTitle,
      description: description || undefined,
      images: images?.map((image) => image.url),
    },
  };
}

/** Structured data for an update, so search engines can show its date and image. */
export function updateJsonLd(page: SeoPage): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: page.title,
    description: pageDescription(page) || undefined,
    datePublished: page.published_at,
    dateModified: page.updated_at,
    image: page.hero_image_url ? [page.hero_image_url] : undefined,
    mainEntityOfPage: absoluteUrl(pagePath(page.kind, page.slug)),
    author: { "@type": "Organization", name: ORG_NAME },
    publisher: { "@type": "Organization", name: ORG_NAME },
  };
}
