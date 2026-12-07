import type { Metadata } from "next";
import { Suspense } from "react";
import { Montserrat, Work_Sans } from "next/font/google";
import { PrivacySafeAnalytics } from "@/components/privacy-safe-analytics";
import { NavigationProgress } from "@/components/navigation-progress";
import "./globals.css";

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-montserrat",
  display: "swap",
});

const workSans = Work_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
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
