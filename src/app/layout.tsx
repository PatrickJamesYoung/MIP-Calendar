import type { Metadata } from "next";
import { Suspense } from "react";
import localFont from "next/font/local";
import { PrivacySafeAnalytics } from "@/components/privacy-safe-analytics";
import { NavigationProgress } from "@/components/navigation-progress";
import "./globals.css";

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

export const metadata: Metadata = {
  referrer: "no-referrer",
  title: "Movement Calendar — Movement Infrastructure Project",
  description:
    "A resource for our community, to help people find ways to plug into actions and events, support organizers in getting the word out, and compile important dates in our political and economic landscape.",
  openGraph: {
    title: "MIP Movement Calendar",
    description: "Grassroots actions and events, Congressional & SCOTUS schedules, and major political timelines.",
    type: "website",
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
      className={`${montserrat.variable} ${workSans.variable}`}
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
