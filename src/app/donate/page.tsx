import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { GivingForm } from "@/components/site/forms/giving-form";
import styles from "@/components/site/forms/giving-form.module.css";
import { SitePageHead } from "@/components/site/page-shell";
import { GIVEBUTTER_ACCOUNT, GIVEBUTTER_CAMPAIGN, GIVING_READY } from "@/lib/giving";
import { ORG_NAME } from "@/lib/seo/site";
import { CONTACT, NEW_SITE_ENABLED } from "@/lib/site-nav";

const description =
  "Give to the Movement Infrastructure Project and help keep equipment, meeting space and training within reach of DC's grassroots movements.";

export const metadata: Metadata = NEW_SITE_ENABLED
  ? {
      title: `Donate | ${ORG_NAME}`,
      description,
      alternates: { canonical: "/donate" },
      openGraph: {
        type: "website",
        siteName: ORG_NAME,
        title: "Donate",
        description,
        url: "/donate",
      },
      // Stay out of search results until people can give here.
      ...(GIVING_READY ? {} : { robots: { index: false, follow: true } }),
    }
  : {};

export default function DonatePage() {
  if (!NEW_SITE_ENABLED) notFound();
  return (
    <div className="site-page flex min-h-screen flex-col">
      <MipSiteHeader />
      <main className="flex-1">
        <SitePageHead lines={["Donate"]}>
          <a className={`site-btn site-btn-solid ${styles.jump}`} href="#give">
            Make a Gift
          </a>
        </SitePageHead>
        <div className={`site-wrap ${styles.layout}`}>
          <div className={styles.copy}>
            <p>
              The {ORG_NAME} supports dozens of grassroots actions and events every month. We
              provide equipment, meeting space, training and other tools to people on the front
              lines of the struggle for justice.
            </p>
            <p>
              We do it with very limited resources. Volunteers run the project, and small donations
              and sliding-scale contributions pay for it.
            </p>
            <h2 className="site-hl">What Your Gift Makes Possible</h2>
            <p>In our first four months, we:</p>
            <ul>
              <li>
                Supported more than 50 actions and events, including the If Not Now Seder at the
                Capitol and a Debt Collective rally.
              </li>
              <li>
                Hosted a dozen trainings and meetings at Petworth United Methodist Church.
              </li>
              <li>Ran six “Gear in the Streets” workshops.</li>
            </ul>
            <h2 className="site-hl">Borrowed Gear or Used Our Space?</h2>
            <p>
              You can make your sliding-scale contribution here too. Give what your group can
              afford.
            </p>
          </div>
          <section aria-labelledby="give">
            <h2 id="give" className="site-hl mb-4">
              Make a Gift
            </h2>
            {GIVING_READY ? (
              <GivingForm account={GIVEBUTTER_ACCOUNT} campaign={GIVEBUTTER_CAMPAIGN} />
            ) : (
              <div className={styles.copy}>
                <p>
                  Online giving is on its way to this page. Until then, email us and we will help
                  you make a gift.
                </p>
                <p>
                  <a
                    className="site-btn"
                    href={`mailto:${CONTACT.email}?subject=Donating%20to%20MIP`}
                  >
                    Email Us About Giving
                  </a>
                </p>
                <p>
                  Or write to <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.
                </p>
              </div>
            )}
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
