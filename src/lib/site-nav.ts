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
const MIGRATED_PATHS = new Set<string>([
  "/about",
  "/calendar-submission-guidelines",
  "/contact",
  "/dc-organizing-principles",
  "/donate",
  "/guide-to-permitting-actions-in-dc",
  "/know-your-rights",
  "/updates",
]);

/**
 * Where the rooms are. The new site uses /space, the address the page has
 * always had on movementinfrastructureproject.org; until it is switched on
 * the page stays at /spaces. Once it is on, /spaces forwards to /space
 * (see FIXED_RULES in lib/site/redirects.ts).
 */
export const SPACE_HREF = NEW_SITE_ENABLED ? "/space" : "/spaces";
export const SPACE_RESERVE_HREF = `${SPACE_HREF}/reserve`;

function content(path: string): string {
  return MIGRATED_PATHS.has(path) ? path : `${MIP_ORIGIN}${path}`;
}

/**
 * What belongs on the Movement Calendar. Linked from the calendar and from
 * the Submit page. The page lives on Squarespace until the new site is on.
 */
export const SUBMISSION_GUIDELINES_HREF = NEW_SITE_ENABLED
  ? content("/calendar-submission-guidelines")
  : `${MIP_ORIGIN}/calendar-submission-guidelines`;

export interface NavLink {
  label: string;
  href: string;
  /** Shorter label for the phone quick-link row. */
  short?: string;
  /** Leaves movementinfrastructureproject.org entirely. */
  offsite?: boolean;
  /** One line on what is there, shown where there is room for it. */
  note?: string;
}

export interface NavGroup {
  label: string;
  /** One line under the heading in the wide menu. */
  blurb?: string;
  links: NavLink[];
}

/** The three things most visitors come to do. Always visible. */
export const PRIMARY_LINKS: NavLink[] = [
  { label: "Calendar", href: "/calendar" },
  { label: "Gear Library", short: "Gear", href: "/gear" },
  { label: "Reserve Space", short: "Space", href: SPACE_HREF },
];

export const RESOURCES_GROUP: NavGroup = {
  label: "DC Resources",
  blurb: "Guides, schedules and maps for organizing in DC.",
  links: [
    {
      label: "Guide to Permitting Actions in DC",
      href: content("/guide-to-permitting-actions-in-dc"),
      note: "Action locations, permit requirements and protest regulations.",
    },
    {
      label: "Know Your Rights",
      href: content("/know-your-rights"),
      note: "Your rights when you protest in DC, and who to call.",
    },
    {
      label: "DC Organizing Principles",
      href: content("/dc-organizing-principles"),
      note: "Principles for groups coming to DC to organize.",
    },
    {
      label: "DC Daybook",
      href: "/daybook",
      note: "MIP's briefing on what is happening in DC.",
    },
    {
      label: "Congressional Schedule",
      href: "/congressional-schedule",
      note: "Days the House and Senate are in session.",
    },
    {
      label: "Supreme Court Calendar",
      href: "/supreme-court",
      note: "Argument days and other dates at the Court.",
    },
    {
      label: "Action Planning Map",
      href: "https://experience.arcgis.com/experience/14cc3e5b18d549a397defa94f94737d0",
      offsite: true,
      note: "An interactive map for planning actions in DC.",
    },
    {
      label: "Trump's Daily Schedule",
      href: "https://rollcall.com/factbase/trump/calendar/",
      offsite: true,
      note: "Roll Call's public calendar.",
    },
  ],
};

export const ABOUT_GROUP: NavGroup = {
  label: "About",
  blurb: "Who we are and how to reach us.",
  links: [
    { label: "About MIP", href: content("/about") },
    { label: "Updates", href: content("/updates") },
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
    { label: "This Week", href: "/this-week" },
    { label: "Submit an event", href: "/submit" },
    { label: "Subscribe to the calendar", href: "/subscribe" },
    { label: "Borrow from the Gear Library", href: "/gear" },
    { label: "Reserve space", href: SPACE_HREF },
    { label: "Donate", href: content("/donate") },
  ],
};

export const CONTACT = {
  email: "Info@MovementInfrastructureProject.org",
  street: "33 Grant Circle NW",
  city: "Washington, DC 20011",
};

export type SocialNetwork = "instagram" | "youtube" | "facebook";

export interface SocialLink {
  network: SocialNetwork;
  /** The network's name, read out to screen readers. */
  label: string;
  href: string;
}

/**
 * MIP's accounts on other sites, shown in the footer in this order. Add a
 * line here to show another one.
 */
export const SOCIAL_LINKS: SocialLink[] = [
  {
    network: "instagram",
    label: "Instagram",
    href: "https://www.instagram.com/movementinfrastructureproject/",
  },
  {
    network: "youtube",
    label: "YouTube",
    href: "https://www.youtube.com/@MovementInfrastructureProject",
  },
  {
    network: "facebook",
    label: "Facebook",
    href: "https://www.facebook.com/profile.php?id=61598063199635",
  },
];

/** True when `href` is the page at `pathname` or a page beneath it. */
export function isCurrent(href: string, pathname: string): boolean {
  if (!href.startsWith("/")) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}
