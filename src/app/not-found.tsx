import type { Metadata } from "next";
import Link from "next/link";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { SitePageHead } from "@/components/site/page-shell";
import { ORG_NAME } from "@/lib/seo/site";
import { CONTACT, NEW_SITE_ENABLED, SPACE_HREF } from "@/lib/site-nav";

export const metadata: Metadata = NEW_SITE_ENABLED
  ? { title: `Page Not Found | ${ORG_NAME}` }
  : { title: "404: This page could not be found." };

/** Where to send someone whose address did not match a page. */
const WAYS_ON = [
  { href: "/calendar", label: "Find an Event", note: "Actions, meetings and trainings across DC." },
  { href: "/gear", label: "Gear Library", note: "Sound systems, stages, tents and more to borrow." },
  { href: SPACE_HREF, label: "Reserve Space", note: "Rooms at 33 Grant Circle NW." },
  { href: "/contact", label: "Contact Us", note: "Tell us what you were looking for." },
];

/**
 * Shown for any address that does not match a page.
 *
 * New site: the standard page frame, with the menu and the main ways on.
 * Otherwise: the plain message the site has always shown, unchanged.
 */
export default function NotFound() {
  if (!NEW_SITE_ENABLED) return <PlainNotFound />;
  return (
    <div className="site-page flex min-h-screen flex-col">
      <MipSiteHeader />
      <main className="flex-1">
        <SitePageHead lines={["Page", "Not Found"]} />
        <div className="site-wrap py-10">
          <p className="mb-8 max-w-[38rem]">
            There is no page at this address. It may have moved when we rebuilt the site, or the
            link may have a typo.
          </p>
          <h2 className="site-hl">Try One of These</h2>
          <ul className="home-res-list mb-8">
            {WAYS_ON.map((way) => (
              <li key={way.href}>
                <Link href={way.href}>{way.label}</Link>
                <span className="home-res-note">{way.note}</span>
              </li>
            ))}
          </ul>
          <p>
            Still stuck? Write to <a className="underline" href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** The framework's stock message, reproduced so the public site is unchanged. */
function PlainNotFound() {
  return (
    <div
      style={{
        fontFamily:
          'system-ui,"Segoe UI",Roboto,Helvetica,Arial,sans-serif,"Apple Color Emoji","Segoe UI Emoji"',
        height: "100vh",
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div>
        <h1
          style={{
            display: "inline-block",
            margin: "0 20px 0 0",
            padding: "0 23px 0 0",
            fontSize: 24,
            fontWeight: 500,
            verticalAlign: "top",
            lineHeight: "49px",
            borderRight: "1px solid rgba(0,0,0,.3)",
          }}
        >
          404
        </h1>
        <div style={{ display: "inline-block" }}>
          <h2 style={{ fontSize: 14, fontWeight: 400, lineHeight: "49px", margin: 0 }}>
            This page could not be found.
          </h2>
        </div>
      </div>
    </div>
  );
}
