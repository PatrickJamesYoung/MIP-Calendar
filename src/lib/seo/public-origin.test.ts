import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Turning on NEXT_PUBLIC_SITE_ON_WWW alone must move every public address
 * the site announces (canonicals, share cards, structured data, sitemap,
 * robots.txt) to www.*, and change nothing while it is off.
 */

const APP = "https://app.movementinfrastructureproject.org";
const WWW = "https://www.movementinfrastructureproject.org";

async function load(www: boolean) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SITE_ON_WWW", www ? "1" : "");
  const site = await import("./site");
  const event = await import("./event");
  const robots = (await import("@/app/robots")).default;
  return { site, event, robots };
}

const sampleEvent = {
  slug: "sample-rally",
  title: "Sample Rally",
  description: "A sample.",
  starts_at: "2027-01-10T17:00:00Z",
  ends_at: "2027-01-10T19:00:00Z",
  timezone: "America/New_York",
  location: "Freedom Plaza, 1455 Pennsylvania Ave NW, Washington, DC",
  host_org: "MIP",
  web_link: null,
  overlay_calendar: null,
} as never;

describe("public origin", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  for (const [www, origin] of [
    [false, APP],
    [true, WWW],
  ] as const) {
    it(`uses ${origin} when the www switch is ${www ? "on" : "off"}`, async () => {
      const { site, event, robots } = await load(www);
      expect(site.SITE_URL).toBe(origin);
      expect(site.absoluteUrl("/gear")).toBe(`${origin}/gear`);
      expect(robots().sitemap).toBe(`${origin}/sitemap.xml`);

      const ld = JSON.stringify([
        event.eventJsonLd(sampleEvent),
        event.eventBreadcrumbJsonLd(sampleEvent),
        event.siteJsonLd(),
      ]);
      expect(ld).toContain(`${origin}/e/sample-rally`);
      const other = origin === APP ? WWW : APP;
      // The organization itself is always www.*; nothing else may use the other host.
      const withoutOrg = ld.replaceAll(`${WWW}/#organization`, "").replaceAll(`"${WWW}"`, "");
      expect(withoutOrg).not.toContain(other);
    });
  }

  it("keeps the organization on www.* either way", async () => {
    for (const www of [false, true]) {
      const { site } = await load(www);
      expect(site.ORG_URL).toBe(WWW);
    }
  });
});
