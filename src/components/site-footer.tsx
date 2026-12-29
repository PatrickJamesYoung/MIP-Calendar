import Link from "next/link";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { NewSiteFooter } from "@/components/site/site-footer";

export function SiteFooter() {
  if (NEW_SITE_ENABLED) return <NewSiteFooter />;
  return (
    <footer className="w-full bg-mip-black text-mip-white mt-16">
      <div
        className="mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4 px-6 py-8"
        style={{ maxWidth: "var(--max-width-content)" }}
      >
        <div className="mip-heading text-lg">Movement Infrastructure Project</div>
        <a
          href="mailto:Info@MovementInfrastructureProject.org"
          className="hover:underline"
        >
          Info@MovementInfrastructureProject.org
        </a>
      </div>
      <div
        className="mx-auto px-6 pb-6 text-xs opacity-60"
        style={{ maxWidth: "var(--max-width-content)" }}
      >
        Unless otherwise stated, MIP did not organize these actions and inclusion is not an endorsement.
        <nav aria-label="Legal" className="mt-3 flex flex-wrap gap-4">
          <Link className="underline" href="/reservations/privacy">Reservations Privacy Policy</Link>
          <Link className="underline" href="/reservations/terms">Reservations Terms of Use</Link>
          {/* The way in for MIP admins. It opens the sign-in page for anyone
              not signed in. Not prefetched: that would send every visitor's
              browser to the sign-in redirect. */}
          <Link className="underline" href="/admin" prefetch={false} rel="nofollow">
            Admin sign in
          </Link>
        </nav>
      </div>
    </footer>
  );
}
