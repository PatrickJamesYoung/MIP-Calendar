import localFont from "next/font/local";

// Typeface for the new site: Work Sans for headings and body text (MIP style
// guide, December 2026), as one file that is requested early. site.css points
// the older --font-work-sans and --font-montserrat names at it, so nothing on
// the new site asks for Montserrat or for a second copy of Work Sans.
const workSansText = localFont({
  src: "./fonts/work-sans-latin.woff2",
  weight: "400 900",
  variable: "--font-work-sans-text",
  display: "swap",
});

export const fontClasses = workSansText.variable;
