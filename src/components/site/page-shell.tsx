import type { CSSProperties, ReactNode } from "react";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";

/**
 * Class and style for a page-width container.
 *
 * New site: the same width and side gutters as the header, so the content
 * lines up with the logo. Otherwise: the container the page already had.
 */
export function wrapProps(
  legacyMaxWidth: string,
  extra = ""
): { className: string; style?: CSSProperties } {
  if (NEW_SITE_ENABLED) return { className: `site-bar ${extra}`.trim() };
  return {
    className: `mx-auto w-full px-6 ${extra}`.trim(),
    style: { maxWidth: legacyMaxWidth },
  };
}

/**
 * Page title band for the new site: the stacked headline blocks on
 * chartreuse (Stacked design concept), with room for the page's main
 * buttons on the right.
 */
export function SitePageHead({
  id,
  lines,
  lede,
  long = false,
  children,
}: {
  id?: string;
  /** The title, one block per entry, in Title Case. */
  lines: string[];
  /** One or two sentences under the title, saying what the page is for. */
  lede?: string | null;
  /** Set for titles with long lines, which are drawn a size smaller so each line fits a phone. */
  long?: boolean;
  /** Buttons shown beside the title. */
  children?: ReactNode;
}) {
  const title = (
    <h1 id={id} className={`site-stack site-stack-page${long ? " site-stack-long" : ""}`}>
      {lines.map((line, i) => (
        <span key={`${i}-${line}`}>
          {line}
          {i < lines.length - 1 ? " " : ""}
        </span>
      ))}
    </h1>
  );
  return (
    <div className="site-page-head">
      {/* The band's background photo is set in the stylesheet, where the
          browser finds it late. These hints name it up front, one per screen
          size, matching the two rules for .site-page-head in site.css. React
          moves them into the page's head. */}
      <link
        rel="preload"
        as="image"
        href="/site/head-collage-800.webp"
        media="not all and (min-width: 700px)"
        fetchPriority="high"
      />
      <link
        rel="preload"
        as="image"
        href="/site/head-collage-1600.webp"
        media="(min-width: 700px)"
        fetchPriority="high"
      />
      <div className="site-bar site-page-head-in">
        {lede ? (
          <div className="site-page-head-title">
            {title}
            <p className="site-page-head-lede">{lede}</p>
          </div>
        ) : (
          title
        )}
        {children && <div className="site-page-head-actions">{children}</div>}
      </div>
    </div>
  );
}

/**
 * Stands in for a list that is still being read from the database. It holds
 * most of a screen of height so the footer does not jump when the list
 * arrives, and tells screen readers that something is on its way.
 */
export function ListLoading({ label }: { label: string }) {
  return (
    <div role="status" className="min-h-[70vh] text-sm text-mip-gray-500">
      {label}
    </div>
  );
}
