import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import Link from "next/link";
import { NEW_SITE_ENABLED, SUBMISSION_GUIDELINES_HREF } from "@/lib/site-nav";
import { SitePageHead } from "@/components/site/page-shell";
import { SubmitForm } from "./submit-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Submit an Event — MIP Movement Calendar",
  description:
    "Share an action, rally, training, or community event in the Washington, DC area for the Movement Infrastructure Project's Movement Calendar.",
  alternates: { canonical: "/submit" },
};

export default async function SubmitPage() {
  const supabase = await createClient();

  const { data: eventTypes } = await supabase
    .from("event_types")
    .select("id, name")
    .order("sort_order");

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null;

  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />

      {NEW_SITE_ENABLED && <SitePageHead lines={["Submit", "an Event"]} />}
      <main
        className={NEW_SITE_ENABLED ? "site-bar site-narrow flex-1 py-10" : "flex-1 mx-auto w-full px-6 py-10"}
        style={NEW_SITE_ENABLED ? undefined : { maxWidth: "760px" }}
      >
        {!NEW_SITE_ENABLED && (
          <h1
            className="mip-heading text-3xl md:text-4xl mip-double-underline inline-block pb-1"
            style={{ color: "var(--color-mip-purple)" }}
          >
            Submit an event
          </h1>
        )}
        <p className="mt-4 text-sm text-mip-gray-700 leading-relaxed">
          Have something to add to the Movement Calendar? Fill out this form and
          an admin will review it within <strong>3 business days</strong>. You&apos;ll
          get an email confirming submission and another when it&apos;s approved.
        </p>
        {NEW_SITE_ENABLED && (
          <p className="mt-2">
            <Link className="site-more" href={SUBMISSION_GUIDELINES_HREF}>
              Calendar Submission Guidelines
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
          </p>
        )}
        <p className="mt-2 text-sm text-mip-gray-500">
          Fields marked * are required.
        </p>

        <SubmitForm
          eventTypes={eventTypes ?? []}
          turnstileSiteKey={siteKey}
        />
      </main>

      <SiteFooter />
    </div>
  );
}
