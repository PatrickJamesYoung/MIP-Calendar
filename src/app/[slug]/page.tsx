import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { PageView } from "@/components/site/page-view";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { getPublishedPage } from "@/lib/site/pages";
import { pageMetadata } from "@/lib/site/seo";
import { isValidSiteSlug } from "@/lib/site/slug";

/**
 * Editable website pages, served at /<address>. Every route with its own
 * folder under src/app wins over this one, and those addresses are reserved
 * in src/lib/site/slug.ts so a page cannot be saved where it would never
 * be shown.
 *
 * Until the new site is switched on this route answers 404 for everything,
 * exactly as an unknown address did before it existed.
 */

// Cached for five minutes; publishing a page refreshes its address at once.
export const revalidate = 300;

const load = cache(async (slug: string) => {
  if (!NEW_SITE_ENABLED || !isValidSiteSlug(slug)) return null;
  return getPublishedPage("page", slug);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await load(slug);
  return page ? pageMetadata(page) : {};
}

export default async function SitePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) notFound();
  return <PageView page={page} />;
}
