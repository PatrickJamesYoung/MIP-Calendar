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
  children,
}: {
  id?: string;
  /** The title, one block per entry, in Title Case. */
  lines: string[];
  /** Buttons shown beside the title. */
  children?: ReactNode;
}) {
  return (
    <div className="site-page-head">
      <div className="site-bar site-page-head-in">
        <h1 id={id} className="site-stack site-stack-page">
          {lines.map((line, i) => (
            <span key={line}>
              {line}
              {i < lines.length - 1 ? " " : ""}
            </span>
          ))}
        </h1>
        {children && <div className="site-page-head-actions">{children}</div>}
      </div>
    </div>
  );
}
