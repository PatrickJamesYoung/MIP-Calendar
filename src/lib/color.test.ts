import { describe, expect, it } from "vitest";
import {
  CHIP_TINT_OPACITY,
  chipTextColor,
  contrastRatio,
  readableOn,
  tintOnWhite,
} from "./color";

describe("contrastRatio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#39375b", "#ffffff")).toBeCloseTo(11.2, 0);
  });
});

describe("chipTextColor", () => {
  const overlayColors = [
    "#39375b", "#e879a1", "#10b981", "#06b6d4",
    "#ec4899", "#a78bfa", "#1e40af", "#3b82f6",
  ];

  it.each(overlayColors)("makes %s readable on its own tint", (color) => {
    const bg = tintOnWhite(color, CHIP_TINT_OPACITY);
    expect(contrastRatio(chipTextColor(color), bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("leaves colours that already pass untouched", () => {
    expect(chipTextColor("#39375b")).toBe("#39375b");
  });

  it("returns unparseable values unchanged", () => {
    expect(readableOn("var(--x)", "#ffffff")).toBe("var(--x)");
  });
});
