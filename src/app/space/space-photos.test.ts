import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FLOOR_PLAN, SPACE_PHOTOS, spacePhotoSrc } from "./space-photos";

const publicDir = path.join(import.meta.dirname, "..", "..", "..", "public");

/** Width and height from a WebP file's header (lossy VP8 or extended VP8X). */
function webpSize(file: string): { w: number; h: number } {
  const b = readFileSync(path.join(publicDir, file));
  expect(b.toString("ascii", 0, 4)).toBe("RIFF");
  const chunk = b.toString("ascii", 12, 16);
  if (chunk === "VP8 ") {
    return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8X") {
    return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  }
  throw new Error(`unexpected WebP chunk ${chunk} in ${file}`);
}

describe("Space page photos", () => {
  it("lists every photo once, with alt text", () => {
    expect(SPACE_PHOTOS.length).toBe(20);
    expect(new Set(SPACE_PHOTOS.map((p) => p.file)).size).toBe(SPACE_PHOTOS.length);
    for (const p of SPACE_PHOTOS) expect(p.alt.length).toBeGreaterThan(20);
  });

  it("matches the stored files' sizes, so the page does not jump while loading", () => {
    for (const p of SPACE_PHOTOS) {
      expect(webpSize(spacePhotoSrc(p, 360))).toEqual({ w: p.w, h: 360 });
      const big = webpSize(spacePhotoSrc(p, 720));
      expect(big.h).toBe(720);
      expect(Math.abs(big.w - p.w * 2)).toBeLessThanOrEqual(1);
    }
  });

  it("has the floor plan at both sizes", () => {
    expect(webpSize(FLOOR_PLAN.small)).toEqual({ w: FLOOR_PLAN.smallWidth, h: FLOOR_PLAN.smallHeight });
    expect(webpSize(FLOOR_PLAN.large)).toEqual({ w: FLOOR_PLAN.largeWidth, h: FLOOR_PLAN.largeHeight });
  });
});
