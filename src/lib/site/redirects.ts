import { RESERVED_PAGE_SLUGS } from "./slug";

/**
 * What happens to an address that is not simply a page.
 *
 * Rules come from two places:
 *   1. FIXED_RULES below: the old Squarespace addresses. In code, so they
 *      are reviewed, tested, and cannot be deleted by accident.
 *   2. The site_redirects table: renames made in the page editor (added
 *      automatically) and anything an admin adds later.
 *
 * Pure functions only. Loading the table is in redirect-snapshot.ts and
 * the responses are built in src/proxy.ts.
 */

export interface FixedRule {
  /** New address, or null when the page is gone on purpose (410). */
  to: string | null;
  /**
   * Give way to a published page at the same address. Used for old posts:
   * publishing one in the editor brings its address back, and archiving it
   * makes the address "gone", with no code change.
   */
  unlessPublished?: true;
}

const gone: FixedRule = { to: null };
const goneUnlessPublished: FixedRule = { to: null, unlessPublished: true };

/** Posts on the Squarespace site, other than the "Get Involved" ones. */
const OLD_POSTS = [
  "our-new-movement-calendar-updates-itself",
  "introducing-our-dc-daybook",
  "movement-block-party-and-organizing-fair",
  "mip-work-party",
  "feds-pizza-fund",
  "force-more-powerful",
  "the-road-ahead-organizing-through-a-second-trump-term",
  "unwelcome-art-to-resist-the-trump-regime",
  "bringing-down-a-dictator",
  "newsies",
  "whose-streets-movement-movie-night",
  "movement-movie-night-no",
  "polls-are-closed-whats-next",
  "defend-democracy-jnypk",
  "defend-democracy",
  "war-game-screening-at-the-movement-infrastructure-project",
  "debate-watch-party",
  "staying-cool-a-health-and-safety-training-for-protestors",
  "foia-requests-keeping-government-honest",
  "mip-legal-training-series-dcs-legal-landscape-and-de-escalation",
  "movement-karaoke-night",
  "dictatorship-or-democracy",
  "save-the-date-barn-raising-weekend",
  "intro",
];

/** Near-duplicates. These redirect even if one is published in the editor. */
const GET_INVOLVED_POSTS = [
  "get-involved-with-the-movement-infrastructure-project",
  "get-involved-with-the-movement-infrastructure-project-1",
  "get-involved-with-the-movement-infrastructure-project-1-at7px",
  "get-involved-with-the-movement-infrastructure-project-bykmk",
  "get-involved-with-the-movement-infrastructure-project-bykmk-ygtm5",
];

export const FIXED_RULES: ReadonlyMap<string, FixedRule> = new Map<string, FixedRule>([
  // Moved
  ["/home", { to: "/" }],
  ["/borrow-gear", { to: "/gear" }],
  ["/submit-an-event", { to: "/submit" }],
  ["/invest", { to: "/donate" }],

  // Gone on purpose
  ["/april-5", gone],
  ["/unwelcoming-committee", gone],
  ["/survey", gone],
  ["/33grant", gone],
  ["/store", gone],
  ["/appointments", gone],
  ["/test-form", gone],

  ["/organizing-partners", gone],
  ["/music", gone],
  ["/gear-in-the-streets", { to: "/gear" }],
  ["/pay-an-invoice", { to: "/donate" }],
  ["/donate-for-gear-or-space", { to: "/donate" }],

  // The rooms page was /spaces in this app before it took the address the
  // Squarespace page always had. Only applies once the new site is on.
  ["/spaces", { to: "/space" }],
  ["/spaces/reserve", { to: "/space/reserve" }],

  // Squarespace menu shortcuts and built-in pages that are not in its sitemap
  ["/about-1", { to: "/about" }],
  ["/dc-resources", { to: "/guide-to-permitting-actions-in-dc" }],
  ["/cart", gone],
  ["/search", { to: "/" }],

  ...OLD_POSTS.map((slug) => [`/updates/${slug}`, goneUnlessPublished] as const),
  ...GET_INVOLVED_POSTS.map(
    (slug) => [`/updates/${slug}`, { to: "/contact" }] as const
  ),
]);

/** What the database adds: editor redirects, and which addresses are live. */
export interface RedirectSnapshot {
  redirects: ReadonlyMap<string, string | null>;
  published: ReadonlySet<string>;
}

export type AddressOutcome =
  | { type: "redirect"; to: string }
  | { type: "gone" }
  /** Not covered by a rule: let the app answer. */
  | { type: "pass" };

/** False for addresses the app itself answers, which skip the lookup. */
export function mayHaveRule(path: string): boolean {
  if (FIXED_RULES.has(path)) return true;
  const [first, ...rest] = path.split("/").filter(Boolean);
  if (!first) return false;
  if (first === "updates") return rest.length === 1;
  return !RESERVED_PAGE_SLUGS.has(first);
}

function ruleFor(
  path: string,
  snapshot: RedirectSnapshot | null
): string | null | undefined {
  const fixed = FIXED_RULES.get(path);
  if (fixed && !fixed.unlessPublished) return fixed.to;
  // Without the database we cannot tell whether a post is published, so
  // the page itself decides rather than risk hiding a live one.
  if (!snapshot || !mayHaveRule(path) || snapshot.published.has(path)) return undefined;
  if (snapshot.redirects.has(path)) return snapshot.redirects.get(path) ?? null;
  return fixed?.to;
}

/**
 * Final outcome for a path. Rules that lead to other rules are followed
 * here, so a visitor is only ever redirected once.
 */
export function resolveAddress(
  path: string,
  snapshot: RedirectSnapshot | null
): AddressOutcome {
  const seen = new Set<string>();
  let current = path;
  for (;;) {
    if (seen.has(current)) return { type: "pass" }; // rules point in a circle
    seen.add(current);
    const next = ruleFor(current, snapshot);
    if (next === null) return { type: "gone" };
    if (next === undefined) break;
    current = next;
    if (!current.startsWith("/")) break;
  }
  return current === path ? { type: "pass" } : { type: "redirect", to: current };
}
