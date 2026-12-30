import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import {
  ABOUT_GROUP,
  CONTACT,
  FOOTER_DO_GROUP,
  RESOURCES_GROUP,
  SOCIAL_LINKS,
  type NavGroup,
  type NavLink,
  type SocialNetwork,
} from "@/lib/site-nav";

/**
 * Footer for the combined MIP website: who we are and how to reach us,
 * then every destination on the site in three plain lists.
 */
export function NewSiteFooter() {
  return (
    <footer className="site-footer mt-16 w-full text-mip-white">
      <div className="site-bar grid gap-x-10 gap-y-10 py-12 md:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/mip-logo-stacked-chartreuse-violet.svg"
            alt="Movement Infrastructure Project"
            width={160}
            height={90}
            loading="lazy"
            className="block h-[90px] w-auto"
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
          {SOCIAL_LINKS.length > 0 && (
            <ul aria-label="MIP on other sites" className="mt-4 flex flex-wrap gap-3">
              {SOCIAL_LINKS.map((link) => (
                <li key={link.network}>
                  <a href={link.href} className="site-social" rel="me">
                    <SocialIcon network={link.network} />
                    <span className="sr-only">
                      MIP on {link.label} (another website)
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <FooterColumn group={FOOTER_DO_GROUP} />
        <FooterColumn group={RESOURCES_GROUP} />
        <FooterColumn group={ABOUT_GROUP} />
      </div>

      <div className="border-t border-white/20">
        <div className="site-bar flex flex-col gap-3 py-6 text-[13px] leading-relaxed text-white/85">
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

/**
 * Simple line drawings of each network's symbol, drawn here because the
 * icon set this app uses no longer ships brand logos.
 */
function SocialIcon({ network }: { network: SocialNetwork }) {
  const common = {
    viewBox: "0 0 24 24",
    width: 22,
    height: 22,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
  };
  if (network === "instagram") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <path d="M17.5 6.5h.01" />
      </svg>
    );
  }
  if (network === "youtube") {
    return (
      <svg {...common}>
        <rect x="2" y="5" width="20" height="14" rx="4" />
        <path d="m10 9 5 3-5 3z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}
