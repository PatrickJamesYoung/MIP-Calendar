import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { SitePageHead } from "@/components/site/page-shell";
import { SubscribePanel } from "./subscribe-panel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: NEW_SITE_ENABLED
    ? "Subscribe to the Movement Calendar | Movement Infrastructure Project"
    : "Subscribe to the Movement Calendar — Movement Infrastructure Project",
  description:
    "Add DC actions and events, the Congressional schedule, and Supreme Court dates to Google Calendar, Apple Calendar, or Outlook with a feed that stays in sync.",
  alternates: { canonical: "/subscribe" },
};

export default async function SubscribePage() {
  const supabase = await createClient();

  const { data: overlays } = await supabase
    .from("overlay_calendars")
    .select("id, name, slug, color")
    .order("sort_order");

  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.movementinfrastructureproject.org";

  return (
    <div className="site-tool min-h-screen flex flex-col">
      <SiteHeader />

      {NEW_SITE_ENABLED && <SitePageHead lines={["Subscribe to", "the Calendar"]} />}
      <main
        className={NEW_SITE_ENABLED ? "site-bar site-narrow flex-1 py-10" : "flex-1 mx-auto w-full px-6 py-10"}
        style={NEW_SITE_ENABLED ? undefined : { maxWidth: "820px" }}
      >
        {!NEW_SITE_ENABLED && (
          <h1
            className="mip-heading text-3xl md:text-4xl mip-double-underline inline-block pb-1"
            style={{ color: "var(--color-mip-purple)" }}
          >
            Subscribe to the calendar
          </h1>
        )}
        <p className="mt-4 text-sm text-mip-gray-700 leading-relaxed">
          Add MIP events to the calendar app you already use. Your calendar will
          stay in sync automatically — as we add, update, or approve events,
          they&apos;ll show up in your calendar within an hour or so (depending on
          how often your calendar client refreshes).
        </p>

        <SubscribePanel siteUrl={siteUrl} overlays={overlays ?? []} />
      </main>

      <SiteFooter />
    </div>
  );
}
