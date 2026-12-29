import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import {
  ABOUT_GROUP,
  CONTACT,
  FOOTER_DO_GROUP,
  RESOURCES_GROUP,
  type NavGroup,
  type NavLink,
} from "@/lib/site-nav";

/**
 * Footer for the combined MIP website: who we are and how to reach us,
 * then every destination on the site in three plain lists.
 */
export function NewSiteFooter() {
  return (
    <footer className="site-footer mt-16 w-full bg-mip-purple text-mip-white">
      <div className="mx-auto grid max-w-[1200px] gap-x-10 gap-y-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/mip-logo-white.png"
            alt="Movement Infrastructure Project"
            width={125}
            height={70}
            loading="lazy"
            className="block h-[70px] w-auto"
          />
          <address className="mt-5 space-y-1 text-[15px] not-italic leading-relaxed">
            <div>{CONTACT.street}</div>
            <div>{CONTACT.city}</div>
            <div className="pt-1">
              <a href={`mailto:${CONTACT.email}`} className="site-footer-link inline-block py-1 [overflow-wrap:anywhere]">
                {CONTACT.email}
              </a>
            </div>
          </address>
        </div>

        <FooterColumn group={FOOTER_DO_GROUP} />
        <FooterColumn group={RESOURCES_GROUP} />
        <FooterColumn group={ABOUT_GROUP} />
      </div>

      <div className="border-t border-white/20">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 py-6 text-[13px] leading-relaxed text-white/85 sm:px-6">
          <p className="max-w-3xl">
            Unless otherwise stated, MIP did not organize the actions listed on
            the calendar and inclusion is not an endorsement.
          </p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-1">
            <Link href="/reservations/privacy" className="site-footer-link inline-block py-1">
              Reservations Privacy Policy
            </Link>
            <Link href="/reservations/terms" className="site-footer-link inline-block py-1">
              Reservations Terms of Use
            </Link>
            {/* The way in for MIP admins. It opens the sign-in page for
                anyone not signed in. Not prefetched: that would send every
                visitor's browser to the sign-in redirect. */}
            <Link
              href="/admin"
              prefetch={false}
              rel="nofollow"
              className="site-footer-link inline-block py-1"
            >
              Admin sign in
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ group }: { group: NavGroup }) {
  const headingId = `footer-${group.label.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <nav aria-labelledby={headingId}>
      <h2 id={headingId} className="site-footer-heading">
        {group.label}
      </h2>
      <ul className="mt-3 space-y-0.5">
        {group.links.map((link) => (
          <li key={link.href}>
            <FooterLink link={link} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function FooterLink({ link }: { link: NavLink }) {
  const className = "site-footer-link inline-flex items-center gap-1 py-1.5 text-[15px]";
  if (link.href.startsWith("/")) {
    return (
      <Link href={link.href} className={className}>
        {link.label}
      </Link>
    );
  }
  return (
    <a href={link.href} className={className}>
      {link.label}
      {link.offsite && (
        <>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
          <span className="sr-only"> (another website)</span>
        </>
      )}
    </a>
  );
}
