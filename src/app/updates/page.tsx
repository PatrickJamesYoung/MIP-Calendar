import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { SitePageHead } from "@/components/site/page-shell";
import { UpdatesList } from "@/components/site/updates-list";
import { ORG_NAME } from "@/lib/seo/site";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { listPublishedUpdates } from "@/lib/site/pages";

/** News from MIP, newest first. */

export const revalidate = 300;

const DESCRIPTION =
  "News and announcements from the Movement Infrastructure Project: new gear, space, tools, and ways to plug in.";

export const metadata: Metadata = NEW_SITE_ENABLED
  ? {
      title: `Updates | ${ORG_NAME}`,
      description: DESCRIPTION,
      alternates: { canonical: "/updates" },
      openGraph: {
        type: "website",
        siteName: ORG_NAME,
        title: "Updates",
        description: DESCRIPTION,
        url: "/updates",
      },
    }
  : {};

export default async function UpdatesIndexPage() {
  if (!NEW_SITE_ENABLED) notFound();
  const updates = await listPublishedUpdates();

  return (
    <div className="site-page flex min-h-screen flex-col">
      <MipSiteHeader />
      <main className="flex-1">
        <SitePageHead
          lines={["Updates"]}
          lede="News and announcements from the Movement Infrastructure Project."
        />
        <div className="site-bar page-body">
          {updates.length === 0 ? (
            <p>
              Nothing posted yet. See what is coming up on the{" "}
              <Link href="/calendar">Movement Calendar</Link>.
            </p>
          ) : (
            <UpdatesList updates={updates} />
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
