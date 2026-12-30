import localFont from "next/font/local";

// Typefaces for the current site. Kept in their own file so that the new
// site, which uses Work Sans throughout, can leave Montserrat out of the
// build (see layout.tsx). The fonts are bundled (SIL Open Font License,
// latin subset, variable weight) instead of fetched from Google Fonts at
// build time, so production builds don't fail when Google's CSS endpoint
// misbehaves for Vercel's builders.
const montserrat = localFont({
  src: "./fonts/montserrat-latin.woff2",
  weight: "400 800",
  variable: "--font-montserrat",
  display: "swap",
});

const workSans = localFont({
  src: "./fonts/work-sans-latin.woff2",
  weight: "500 900",
  variable: "--font-work-sans",
  display: "swap",
});

// The same Work Sans file with the Regular weight switched on, for the new
// website pages, where Work Sans is also the body face (MIP style guide,
// December 2026). Kept separate so text on the existing pages does not change.
const workSansText = localFont({
  src: "./fonts/work-sans-latin.woff2",
  weight: "400 900",
  variable: "--font-work-sans-text",
  display: "swap",
  preload: false,
});

export const fontClasses = `${montserrat.variable} ${workSans.variable} ${workSansText.variable}`;
