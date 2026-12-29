/**
 * Navigation for the combined MIP website.
 *
 * One list feeds the header, the phone menu, and the footer, so a page
 * added here appears everywhere at once.
 *
 * Until the Squarespace pages have moved into this app, links to them go
 * to the Squarespace site. Add a path to MIGRATED_PATHS when its page
 * exists here and every link switches over.
 */

export const MIP_ORIGIN = "https://www.movementinfrastructureproject.org";

/**
 * The new header and footer are shown when NEXT_PUBLIC_NEW_SITE is "1", and
 * automatically on Vercel previews of branches named "site-…", so the work
 * in progress can be reviewed without changing what the public sees.
 */
export const NEW_SITE_ENABLED =
  process.env.NEXT_PUBLIC_NEW_SITE === "1" ||
  (process.env.NEXT_PUBLIC_VERCEL_ENV === "preview" &&
    (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF ?? "").startsWith("site-"));

/** Content pages that now live in this app rather than on Squarespace. */
const MIGRATED_PATHS = new Set<string>([]);

function content(path: string): string {
  return MIGRATED_PATHS.has(path) ? path : `${MIP_ORIGIN}${path}`;
}

export interface NavLink {
  label: string;
  href: string;
  /** Shorter label for the phone quick-link row. */
  short?: string;
  /** Leaves movementinfrastructureproject.org entirely. */
  offsite?: boolean;
}

export interface NavGroup {
  label: string;
  links: NavLink[];
}

/** The three things most visitors come to do. Always visible. */
export const PRIMARY_LINKS: NavLink[] = [
  { label: "Calendar", href: "/calendar" },
  { label: "Borrow Gear", short: "Gear", href: "/gear" },
  { label: "Use Our Space", short: "Space", href: "/spaces" },
];

export const RESOURCES_GROUP: NavGroup = {
  label: "DC Resources",
  links: [
    { label: "DC Daybook", href: "/daybook" },
    { label: "Gear in the Streets", href: content("/gear-in-the-streets") },
    {
      label: "DC Organizing Principles",
      href: content("/dc-organizing-principles"),
    },
    {
      label: "Guide to Permitting Actions in DC",
      href: content("/guide-to-permitting-actions-in-dc"),
    },
    { label: "Know Your Rights", href: content("/know-your-rights") },
    { label: "Congressional Schedule", href: "/congressional-schedule" },
    { label: "Supreme Court Calendar", href: "/supreme-court" },
    {
      label: "Action Planning Map",
      href: "https://experience.arcgis.com/experience/14cc3e5b18d549a397defa94f94737d0",
      offsite: true,
    },
    {
      label: "Trump's Daily Schedule",
      href: "https://rollcall.com/factbase/trump/calendar/",
      offsite: true,
    },
  ],
};

export const ABOUT_GROUP: NavGroup = {
  label: "About",
  links: [
    { label: "About MIP", href: content("/about") },
    { label: "Organizing Partners", href: content("/organizing-partners") },
    { label: "Updates", href: content("/updates") },
    { label: "Music", href: content("/music") },
    { label: "Contact", href: content("/contact") },
  ],
};

export const NAV_GROUPS: NavGroup[] = [RESOURCES_GROUP, ABOUT_GROUP];

export const DONATE_LINK: NavLink = { label: "Donate", href: content("/donate") };
export const SUBSCRIBE_LINK: NavLink = { label: "Subscribe", href: "/subscribe" };

/** Footer column for things people do here. */
export const FOOTER_DO_GROUP: NavGroup = {
  label: "Get started",
  links: [
    { label: "Find an event", href: "/calendar" },
    { label: "Submit an event", href: "/submit" },
    { label: "Subscribe to the calendar", href: "/subscribe" },
    { label: "Borrow gear", href: "/gear" },
    { label: "Reserve space", href: "/spaces" },
    { label: "Donate", href: content("/donate") },
    { label: "Pay an invoice", href: content("/pay-an-invoice") },
  ],
};

export const CONTACT = {
  email: "Info@MovementInfrastructureProject.org",
  street: "33 Grant Circle NW",
  city: "Washington, DC 20011",
};

/** True when `href` is the page at `pathname` or a page beneath it. */
export function isCurrent(href: string, pathname: string): boolean {
  if (!href.startsWith("/")) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}
