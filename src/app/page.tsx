import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { HomePage } from "@/components/site/home/home-page";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { ORG_NAME } from "@/lib/seo/site";

/**
 * The root address.
 *
 * Today it sends visitors to the calendar with a permanent (308) redirect,
 * so search engines credit /calendar rather than treating the root as a
 * separate, temporary address. Once the new site is switched on it becomes
 * the MIP homepage.
 */

// Events on the homepage are refreshed every five minutes.
export const revalidate = 300;

const DESCRIPTION =
  "Borrow sound systems and event gear, book meeting space at 33 Grant Circle NW, and find actions and events in Washington, DC. Shared tools for organizers, from the Movement Infrastructure Project.";

export const metadata: Metadata = NEW_SITE_ENABLED
  ? {
      title: `${ORG_NAME}: Shared Tools for Social Movements`,
      description: DESCRIPTION,
      alternates: { canonical: "/" },
      openGraph: {
        type: "website",
        siteName: ORG_NAME,
        title: ORG_NAME,
        description: DESCRIPTION,
        url: "/",
      },
    }
  : {};

export default function RootPage() {
  if (!NEW_SITE_ENABLED) permanentRedirect("/calendar");
  return <HomePage />;
}
