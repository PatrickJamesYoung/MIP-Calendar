import { describe, expect, it } from "vitest";
import {
  ABOUT_GROUP,
  DONATE_LINK,
  FOOTER_DO_GROUP,
  MIP_ORIGIN,
  NAV_GROUPS,
  PRIMARY_LINKS,
  RESOURCES_GROUP,
  isCurrent,
} from "./site-nav";

const everyLink = [
  ...PRIMARY_LINKS,
  ...NAV_GROUPS.flatMap((g) => g.links),
  ...FOOTER_DO_GROUP.links,
  DONATE_LINK,
];

describe("isCurrent", () => {
  it("matches the page itself and pages beneath it", () => {
    expect(isCurrent("/gear", "/gear")).toBe(true);
    expect(isCurrent("/gear", "/gear/reserve")).toBe(true);
  });

  it("does not match a different page that starts with the same letters", () => {
    expect(isCurrent("/gear", "/gear-in-the-streets")).toBe(false);
    expect(isCurrent("/calendar", "/")).toBe(false);
  });

  it("never marks a link to another site as the current page", () => {
    expect(isCurrent(`${MIP_ORIGIN}/about`, "/about")).toBe(false);
  });
});

describe("navigation data", () => {
  it("gives every link a label and an address that is a path or https URL", () => {
    for (const link of everyLink) {
      expect(link.label.trim()).not.toBe("");
      expect(link.href).toMatch(/^(\/|https:\/\/)/);
    }
  });

  it("has no repeated address inside a menu, so list keys stay unique", () => {
    for (const links of [
      PRIMARY_LINKS,
      RESOURCES_GROUP.links,
      ABOUT_GROUP.links,
      FOOTER_DO_GROUP.links,
    ]) {
      const hrefs = links.map((l) => l.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
    }
  });

  it("keeps the phone quick-link labels short enough for one row at 320px", () => {
    for (const link of PRIMARY_LINKS) {
      expect((link.short ?? link.label).length).toBeLessThanOrEqual(8);
    }
  });

  it("flags links that leave the MIP domain", () => {
    for (const link of everyLink) {
      const leavesMip =
        link.href.startsWith("https://") && !link.href.startsWith(MIP_ORIGIN);
      expect(Boolean(link.offsite)).toBe(leavesMip);
    }
  });
});
