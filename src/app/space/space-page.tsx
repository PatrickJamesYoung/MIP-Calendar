import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { MipSiteHeader } from "@/components/mip-site-header";
import { SiteFooter } from "@/components/site-footer";
import { SpacesBrowser } from "./spaces-browser";
import { NEW_SITE_ENABLED, SPACE_HREF } from "@/lib/site-nav";
import { ListLoading, SitePageHead, wrapProps } from "@/components/site/page-shell";
import { ScrollToHashWhenReady, SpaceGallery } from "./space-gallery";
import {
  AGREEMENTS_ID,
  FLOOR_PLAN_ID,
  ROOMS_ID,
  SpaceFloorPlan,
  SpaceJumpLinks,
  SpaceUseAgreements,
} from "./space-extras";

interface Space {
  id: string;
  slug: string;
  name: string;
  category: string | null;
  capacity: number | null;
  suggested_contribution_per_hour: number;
  short_description: string | null;
  how_to_use_url: string | null;
  photo_url: string | null;
  sort_order: number;
}

interface Setting {
  key: string;
  value: unknown;
}

/**
 * The rooms page. Shown at /space on the new site and at /spaces until
 * then; the two route files next to this one decide which.
 */

export const spaceMetadata = {
  title: "Meeting and Event Space in DC | Movement Infrastructure Project",
  description:
    "Reserve a meeting room, classroom or art and production space at 33 Grant Circle NW in Washington, DC for movement meetings, trainings and events. Each room lists a suggested hourly contribution.",
  // Only the new site declares a canonical address; the live page is
  // left exactly as it was.
  ...(NEW_SITE_ENABLED ? { alternates: { canonical: SPACE_HREF } } : {}),
};

/**
 * The intro text is written in the admin editor, which offers heading
 * levels 3 and 4. On the new site the page title is the only level 1, so
 * the intro's headings move up one level (3 to 2, 4 to 3) to keep the
 * outline in order for screen readers.
 */
function raiseHeadings(html: string): string {
  return html.replace(/<(\/?)h([34])(?=[\s>])/gi, (_m, slash, level) =>
    `<${slash}h${Number(level) - 1}`
  );
}

/** Sections below the room list that other pages link to. */
const HASH_TARGETS = [ROOMS_ID, FLOOR_PLAN_ID, AGREEMENTS_ID];

/**
 * The introduction and the rooms, read from the database. They sit inside
 * the page's own waiting boundary, so the header and title band are sent at
 * once and the rest follows when the database answers.
 */
async function SpaceCatalog() {
  const supabase = await createClient();

  const [spacesRes, settingsRes] = await Promise.all([
    supabase
      .from("spaces")
      .select(
        "id,slug,name,category,capacity,suggested_contribution_per_hour,short_description,how_to_use_url,photo_url,sort_order"
      )
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("spaces_settings")
      .select("key,value")
      .in("key", [
        "storefront_info_html",
        "donation_min_hours",
        "tier_full_label",
        "tier_mid_label",
        "tier_low_label",
        "tier_full_multiplier",
        "tier_mid_multiplier",
        "tier_low_multiplier",
      ]),
  ]);

  const spaces = (spacesRes.data ?? []) as Space[];
  const settings = (settingsRes.data ?? []) as Setting[];
  const s = new Map(settings.map((row) => [row.key, row.value]));

  const storefrontInfoHtml =
    (s.get("storefront_info_html") as string) ??
    "<p>Welcome. Use the form below to request space at our building.</p>";
  const donationMinHours = Number(s.get("donation_min_hours") ?? 2);
  const tierLabels = {
    full: (s.get("tier_full_label") as string | undefined) ?? "Well-resourced organization",
    mid: (s.get("tier_mid_label") as string | undefined) ?? "Small organization or coalition",
    low: (s.get("tier_low_label") as string | undefined) ?? "Volunteer group or individual",
  };
  const tierMultipliers = {
    full: Number(s.get("tier_full_multiplier") ?? 1),
    mid: Number(s.get("tier_mid_multiplier") ?? 0.85),
    low: Number(s.get("tier_low_multiplier") ?? 0.65),
  };

  return (
    <>
        {/* Admin-editable info panel. HTML comes from spaces_settings and is
            written through a TipTap editor in /admin/spaces/settings, so we
            trust the shape. */}
        <section
          className={
            NEW_SITE_ENABLED
              ? "space-intro mb-8 max-w-3xl space-y-4 text-mip-gray-700"
              : "mb-8 max-w-3xl space-y-4 text-mip-gray-700 prose prose-sm max-w-none"
          }
          dangerouslySetInnerHTML={{
            __html: NEW_SITE_ENABLED
              ? raiseHeadings(storefrontInfoHtml)
              : storefrontInfoHtml,
          }}
        />
        <Suspense fallback={null}>
          <div id={NEW_SITE_ENABLED ? ROOMS_ID : undefined}>
            <SpacesBrowser
              spaces={spaces}
              donationMinHours={donationMinHours}
              tierLabels={tierLabels}
              tierMultipliers={tierMultipliers}
            />
          </div>
          {NEW_SITE_ENABLED && (
            <ScrollToHashWhenReady ids={HASH_TARGETS} />
          )}
        </Suspense>
    </>
  );
}

export function SpacePage() {
  return (
    <div className="site-tool min-h-screen flex flex-col">
      <MipSiteHeader />
      {NEW_SITE_ENABLED && <SitePageHead lines={["Reserve", "Space"]} />}
      <main {...wrapProps("1200px", "py-8 flex-1")}>
        {!NEW_SITE_ENABLED && (
          <h1
            className="mip-heading text-3xl md:text-4xl mb-4"
            style={{ color: "var(--color-mip-purple)" }}
          >
            Space Reservations
          </h1>
        )}
        {/* New site: photos of the building open the page, followed by
            quick links to the rooms, floor plan and agreements below. */}
        {NEW_SITE_ENABLED && (
          <>
            <SpaceGallery />
            <SpaceJumpLinks />
          </>
        )}
        <Suspense fallback={<ListLoading label="Loading the rooms…" />}>
          <SpaceCatalog />
        </Suspense>
        {NEW_SITE_ENABLED && (
          <>
            <SpaceFloorPlan />
            <SpaceUseAgreements />
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
