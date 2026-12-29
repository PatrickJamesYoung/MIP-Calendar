import type { Metadata } from "next";
import { SITE_NAME } from "./site";

/** Title, description, canonical URL, feed link, and share card for a landing page. */
export function landingMetadata(page: {
  title: string;
  shareTitle: string;
  description: string;
  path: string;
  feed: string;
  card: string;
}): Metadata {
  const image = `/og/${page.card}.png`;
  return {
    title: page.title,
    description: page.description,
    alternates: {
      canonical: page.path,
      types: { "text/calendar": page.feed },
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: page.shareTitle,
      description: page.description,
      url: page.path,
      images: [{ url: image, width: 1200, height: 630, alt: page.shareTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: page.shareTitle,
      description: page.description,
      images: [image],
    },
  };
}
