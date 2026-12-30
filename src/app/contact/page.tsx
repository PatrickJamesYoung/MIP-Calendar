import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { ContactForm } from "@/components/site/forms/contact-form";
import styles from "@/components/site/forms/forms.module.css";
import { SitePageHead } from "@/components/site/page-shell";
import { ORG_NAME } from "@/lib/seo/site";
import { CONTACT, NEW_SITE_ENABLED, SPACE_HREF } from "@/lib/site-nav";

const description =
  "Send a message to the Movement Infrastructure Project in Washington, DC with questions, ideas or an offer to help.";

export const metadata: Metadata = NEW_SITE_ENABLED
  ? {
      title: `Contact Us | ${ORG_NAME}`,
      description,
      alternates: { canonical: "/contact" },
      openGraph: {
        type: "website",
        siteName: ORG_NAME,
        title: "Contact Us",
        description,
        url: "/contact",
      },
    }
  : {};

export default function ContactPage() {
  if (!NEW_SITE_ENABLED) notFound();
  return (
    <div className="site-page flex min-h-screen flex-col">
      <MipSiteHeader />
      <main className="flex-1">
        <SitePageHead lines={["Contact", "Us"]} />
        <div className={`site-wrap py-10 ${styles.layout}`}>
          <div>
            <p className="mb-6">
              Have a question, an idea, or want to help? Send us a message. All fields are required.
            </p>
            <ContactForm turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null} />
          </div>
          <aside className={styles.aside} aria-labelledby="contact-other">
            <h2 id="contact-other" className="site-hl">
              Gear, Space and Events
            </h2>
            <p>These requests have their own forms, so please do not send them here.</p>
            <ul>
              <li>
                <Link href="/gear">Borrow from the Gear Library</Link>
              </li>
              <li>
                <Link href={SPACE_HREF}>Reserve space</Link>
              </li>
              <li>
                <Link href="/submit">Submit an event</Link>
              </li>
            </ul>
            <p>
              Prefer email? Write to <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.
            </p>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
