"use client";

import { useEffect } from "react";
import Link from "next/link";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { SitePageHead } from "@/components/site/page-shell";
import { CONTACT, NEW_SITE_ENABLED } from "@/lib/site-nav";

/**
 * Shown when a page fails while loading.
 *
 * New site: the standard page frame, a way to retry and a way out.
 * Otherwise: a plain message, close to what the site showed before.
 */
export default function PageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  if (!NEW_SITE_ENABLED) {
    return (
      <div style={{ padding: "4rem 1.5rem", textAlign: "center" }}>
        <h2 style={{ fontSize: 18, fontWeight: 600 }}>Something went wrong.</h2>
        <p style={{ marginTop: 12 }}>
          <button type="button" onClick={reset} style={{ textDecoration: "underline" }}>
            Try again
          </button>
        </p>
      </div>
    );
  }

  return (
    <div className="site-page flex min-h-screen flex-col">
      <MipSiteHeader />
      <main className="flex-1">
        <SitePageHead lines={["Something", "Went Wrong"]} />
        <div className="site-wrap py-10">
          <p className="mb-6 max-w-[38rem]">
            This page did not load. The problem is on our side, not yours. Try again, and if it
            keeps happening, write to <a className="underline" href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" className="site-btn" onClick={reset}>
              Try Again
            </button>
            <Link className="underline" href="/calendar">Go to the Calendar</Link>
          </div>
          {error.digest && <p className="site-fine mt-8">Reference: {error.digest}</p>}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
