import type { MetadataRoute } from "next";
import { PUBLIC_ORIGIN } from "@/lib/site/hosts";

/**
 * Crawl rules for search engines and AI search tools.
 *
 * Everything public is open. Admin, API, and sign-in routes are kept out.
 * The search crawlers behind Google, Bing, ChatGPT, Perplexity, and Claude
 * are named explicitly so a host- or CDN-level "block AI bots" default can
 * never be read as our intent. /embed is not listed on purpose: those pages
 * carry a noindex tag, which crawlers can only honor if they may fetch it.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: [
          "*",
          "Googlebot",
          "Bingbot",
          "OAI-SearchBot",
          "PerplexityBot",
          "Claude-SearchBot",
          "DuckDuckBot",
        ],
        allow: "/",
        disallow: ["/admin", "/api/", "/auth/"],
      },
    ],
    sitemap: `${PUBLIC_ORIGIN}/sitemap.xml`,
  };
}
