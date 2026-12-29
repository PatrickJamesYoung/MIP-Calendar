/**
 * Colour helpers for calendar chips. Overlay calendars carry a brand colour
 * chosen for dots and bars; several of them are too light to read as small
 * text on a pale tint of themselves.
 */

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

function toHex([r, g, b]: Rgb): string {
  return (
    "#" +
    [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")
  );
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const ra = parseHex(a);
  const rb = parseHex(b);
  if (!ra || !rb) return 1;
  const [hi, lo] = [luminance(ra), luminance(rb)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `color` painted over white at the given opacity (0–1). */
export function tintOnWhite(color: string, opacity: number): string {
  const rgb = parseHex(color);
  if (!rgb) return "#ffffff";
  return toHex(rgb.map((v) => v * opacity + 255 * (1 - opacity)) as Rgb);
}

/** Opacity of the two-digit hex alpha "18" the chips use for their tint. */
export const CHIP_TINT_OPACITY = 0x18 / 255;

/**
 * The same hue as `color`, darkened just far enough to reach `minRatio`
 * against `background`. Returns `color` unchanged when it already passes
 * or cannot be parsed.
 */
export function readableOn(
  color: string,
  background: string,
  minRatio = 4.5
): string {
  const rgb = parseHex(color);
  if (!rgb || !parseHex(background)) return color;
  for (let step = 0; step <= 20; step++) {
    const keep = 1 - step * 0.05;
    const candidate = toHex(rgb.map((v) => v * keep) as Rgb);
    if (contrastRatio(candidate, background) >= minRatio) return candidate;
  }
  return "#000000";
}

/** Text colour for a chip whose background is a pale tint of `color`. */
export function chipTextColor(color: string): string {
  return readableOn(color, tintOnWhite(color, CHIP_TINT_OPACITY));
}
