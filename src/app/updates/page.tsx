import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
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
    <div className="min-h-screen flex flex-col bg-mip-white">
      <MipSiteHeader />
      <main className="flex-1 w-full px-5 sm:px-6 pt-10 pb-16 md:pt-14 md:pb-20">
        <div className="mx-auto w-full" style={{ maxWidth: "46rem" }}>
          <h1
            className="mip-heading text-[2rem] leading-[1.1] sm:text-[2.5rem] md:text-[3rem]"
            style={{ color: "var(--color-mip-purple)" }}
          >
            Updates
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-mip-gray-700">
            News and announcements from the Movement Infrastructure Project.
          </p>

          {updates.length === 0 ? (
            <p className="mt-10 text-mip-gray-700">
              Nothing posted yet. See what is coming up on the{" "}
              <Link
                href="/calendar"
                className="font-semibold underline underline-offset-4"
                style={{ color: "var(--color-mip-purple)" }}
              >
                movement calendar
              </Link>
              .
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
