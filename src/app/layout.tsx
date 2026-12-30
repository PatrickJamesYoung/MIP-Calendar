import type { Metadata } from "next";
import { Suspense } from "react";
import { PrivacySafeAnalytics } from "@/components/privacy-safe-analytics";
import { NavigationProgress } from "@/components/navigation-progress";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import "./globals.css";
import "./site.css";

// Which typefaces ship depends on the build. The current site loads
// Montserrat and Work Sans (fonts-legacy.ts); the new site loads Work Sans
// alone (fonts-new.ts). The comparison is written out on the build-time
// variables, matching NEW_SITE_ENABLED, so the bundler drops the branch that
// is not used and its font files with it.
const fontClasses =
  process.env.NEXT_PUBLIC_NEW_SITE === "1" ||
  (process.env.NEXT_PUBLIC_VERCEL_ENV === "preview" &&
    (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF ?? "").startsWith("site-"))
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("./fonts-new") as typeof import("./fonts-new")).fontClasses
    : // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("./fonts-legacy") as typeof import("./fonts-legacy")).fontClasses;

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
      className={`${fontClasses}${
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
