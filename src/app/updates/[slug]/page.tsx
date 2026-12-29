import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { PageView } from "@/components/site/page-view";
import { breadcrumbJsonLd } from "@/lib/seo/event";
import { jsonLdScript } from "@/lib/seo/site";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { getPublishedPage } from "@/lib/site/pages";
import { pageMetadata, updateJsonLd } from "@/lib/site/seo";
import { isValidSiteSlug, pagePath } from "@/lib/site/slug";

/** One update (news post), served at /updates/<address>. */

export const revalidate = 300;

const load = cache(async (slug: string) => {
  if (!NEW_SITE_ENABLED || !isValidSiteSlug(slug)) return null;
  return getPublishedPage("update", slug);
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

export default async function UpdatePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) notFound();
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(updateJsonLd(page)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript(
            breadcrumbJsonLd([
              { name: "Updates", path: "/updates" },
              { name: page.title, path: pagePath("update", page.slug) },
            ])
          ),
        }}
      />
      <PageView page={page} />
    </>
  );
}
