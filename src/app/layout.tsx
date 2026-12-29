import type { Metadata } from "next";
import { Suspense } from "react";
import localFont from "next/font/local";
import { PrivacySafeAnalytics } from "@/components/privacy-safe-analytics";
import { NavigationProgress } from "@/components/navigation-progress";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import "./globals.css";
import "./site.css";

// Fonts are bundled (SIL Open Font License, latin subset, variable weight)
// instead of fetched from Google Fonts at build time, so production builds
// don't fail when Google's CSS endpoint misbehaves for Vercel's builders.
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

export const metadata: Metadata = {
  // Resolves relative canonical and share-image URLs against the public host,
  // including on preview and *.vercel.app copies of the site.
  metadataBase: new URL(SITE_URL),
  referrer: "no-referrer",
  title: "Movement Calendar — Movement Infrastructure Project",
  description:
    "A resource for our community, to help people find ways to plug into actions and events, support organizers in getting the word out, and compile important dates in our political and economic landscape.",
  openGraph: {
    title: "MIP Movement Calendar",
    description: "Grassroots actions and events, Congressional & SCOTUS schedules, and major political timelines.",
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${montserrat.variable} ${workSans.variable} ${workSansText.variable}${
        // Switches the calendar, gear and space pages to the new colors and type (site.css).
        NEW_SITE_ENABLED ? " site-new" : ""
      }`}
    >
      <body className="antialiased">
        {/* Suspense: useSearchParams must not opt static pages out of prerendering. */}
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        {children}
        <PrivacySafeAnalytics />
      </body>
    </html>
  );
}
