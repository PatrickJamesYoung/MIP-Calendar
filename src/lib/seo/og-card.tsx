import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

/**
 * Branded 1200×630 share card shown when a calendar link is posted in
 * Signal, Slack, iMessage, or on social media.
 *
 * Uses the MIP palette and typefaces (Work Sans for headings, Montserrat
 * for text). Fonts are latin-subset static instances kept next to the
 * routes that use them, because the image renderer cannot read the
 * variable woff2 files the site itself is styled with.
 */

const PURPLE = "#39375b";
const YELLOW = "#c2e812";
const CREAM = "#faf7f0";
const GRAY = "#3f3f46";

const FONT_DIR = path.join(process.cwd(), "src/app/og/fonts");

let fontsPromise: Promise<
  { name: string; data: Buffer; weight: 500 | 700; style: "normal" }[]
> | null = null;

function loadFonts() {
  fontsPromise ??= Promise.all([
    readFile(path.join(FONT_DIR, "work-sans-700.ttf")),
    readFile(path.join(FONT_DIR, "montserrat-500.ttf")),
    readFile(path.join(FONT_DIR, "montserrat-700.ttf")),
  ]).then(([workSans, montserrat, montserratBold]) => [
    { name: "Work Sans", data: workSans, weight: 700 as const, style: "normal" as const },
    { name: "Montserrat", data: montserrat, weight: 500 as const, style: "normal" as const },
    { name: "Montserrat", data: montserratBold, weight: 700 as const, style: "normal" as const },
  ]);
  return fontsPromise;
}

export interface OgCard {
  /** Small uppercase label above the title, e.g. the overlay calendar name. */
  eyebrow: string;
  /** Accent color for the eyebrow dot and date block. */
  accent?: string;
  title: string;
  /** Up to two short lines under the title (date and time, location). */
  lines?: string[];
  /** Calendar-style date block for single events. */
  date?: { month: string; day: string; weekday: string };
}

/** Drop emoji and trim to a length the card can hold. */
export function cardText(text: string, max: number): string {
  const clean = text
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s.,;:–—-]+$/, "")}…`;
}

function titleSize(length: number): number {
  if (length <= 32) return 76;
  if (length <= 60) return 62;
  if (length <= 95) return 52;
  return 44;
}

export async function renderOgCard(card: OgCard): Promise<ImageResponse> {
  const accent = card.accent ?? PURPLE;
  const title = cardText(card.title, 130);
  const lines = (card.lines ?? []).map((l) => cardText(l, 70)).filter(Boolean).slice(0, 2);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: CREAM,
          fontFamily: "Montserrat",
          color: GRAY,
        }}
      >
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "row",
            padding: "64px 72px 40px 72px",
          }}
        >
          <div style={{ flex: 1, display: "flex", flexDirection: "column", paddingRight: 48 }}>
            <div style={{ display: "flex", alignItems: "center" }}>
              <div
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  backgroundColor: accent,
                  marginRight: 14,
                }}
              />
              <div
                style={{
                  fontSize: 24,
                  fontWeight: 700,
                  letterSpacing: 3,
                  textTransform: "uppercase",
                  color: PURPLE,
                }}
              >
                {cardText(card.eyebrow, 44)}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                marginTop: 34,
                fontFamily: "Work Sans",
                fontWeight: 700,
                fontSize: titleSize(title.length),
                lineHeight: 1.08,
                letterSpacing: -1,
                color: PURPLE,
              }}
            >
              {title}
            </div>

            <div style={{ display: "flex", flexDirection: "column", marginTop: 30 }}>
              {lines.map((line, i) => (
                <div
                  key={i}
                  style={{ display: "flex", fontSize: 30, fontWeight: 500, lineHeight: 1.4 }}
                >
                  {line}
                </div>
              ))}
            </div>
          </div>

          {card.date && (
            <div
              style={{
                width: 200,
                height: 200,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: accent,
                color: "#ffffff",
                borderRadius: 10,
              }}
            >
              <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: 3 }}>
                {card.date.month}
              </div>
              <div
                style={{
                  fontFamily: "Work Sans",
                  fontSize: 104,
                  fontWeight: 700,
                  lineHeight: 1,
                  marginTop: 2,
                }}
              >
                {card.date.day}
              </div>
              <div style={{ fontSize: 24, fontWeight: 500, letterSpacing: 3, marginTop: 6 }}>
                {card.date.weekday}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 72px",
            height: 92,
            backgroundColor: PURPLE,
            color: "#ffffff",
            borderTop: `10px solid ${YELLOW}`,
          }}
        >
          <div style={{ display: "flex", fontFamily: "Work Sans", fontWeight: 700, fontSize: 32 }}>
            MIP Movement Calendar
          </div>
          <div style={{ display: "flex", fontSize: 22, fontWeight: 500 }}>
            Movement Infrastructure Project
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: await loadFonts(),
      headers: {
        // Event details can change, so cards must not be cached forever.
        "Cache-Control":
          "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
      },
    }
  );
}
