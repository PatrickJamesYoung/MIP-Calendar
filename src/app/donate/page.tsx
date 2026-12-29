import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { CONTACT, NEW_SITE_ENABLED } from "@/lib/site-nav";
import { ORG_NAME } from "@/lib/seo/site";

/**
 * Placeholder for the donation page. The real page (a Givebutter form) is
 * still to be built; until then this keeps the Donate button from leading
 * nowhere on previews. Kept out of search results.
 */

export const metadata: Metadata = NEW_SITE_ENABLED
  ? {
      title: `Donate | ${ORG_NAME}`,
      description: `Support the ${ORG_NAME}.`,
      robots: { index: false, follow: true },
    }
  : {};

export default function DonatePage() {
  if (!NEW_SITE_ENABLED) notFound();
  return (
    <div className="site-page flex min-h-screen flex-col">
      <MipSiteHeader />
      <main className="flex-1">
        <div className="site-plain-head">
          <div className="site-wrap">
            <h1 className="site-stack">
              <span>Donate</span>
            </h1>
          </div>
        </div>
        <div className="site-wrap site-plain-body">
          <p>
            Our new donation page is on its way. Until it is ready, email us and we will help you
            make a gift to the {ORG_NAME}.
          </p>
          <p>
            <a className="site-btn" href={`mailto:${CONTACT.email}?subject=Donating%20to%20MIP`}>
              Email Us About Giving
            </a>
          </p>
          <p>
            Or write to <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
