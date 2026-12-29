import sanitizeHtml from "sanitize-html";
import { isResizable } from "@/lib/image-hosts";
import { responsiveSource } from "@/lib/images";

/**
 * Cleans page HTML written in the editor (or imported from Squarespace).
 * It runs twice: when a page is saved, so only clean HTML is stored, and
 * again when a page is shown, so nothing unsafe reaches a visitor even if a
 * row was written some other way.
 *
 *  - Only the tags the editor produces are kept; scripts, styles, frames,
 *    and inline event handlers are dropped.
 *  - The page title is the only <h1>, so an <h1> in the body becomes <h2>.
 *  - Images must come from this site's storage (or another host we already
 *    resize). They are served at a size that fits the screen and load
 *    lazily. An image from anywhere else is removed.
 *  - Links stay in the same tab. Links to other sites get rel="noopener".
 *  - A wide table scrolls sideways inside itself on a small screen, so when
 *    shown it can take keyboard focus and be scrolled with the arrow keys.
 */

const ALLOWED_TAGS = [
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "s",
  "code",
  "pre",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "blockquote",
  "hr",
  "a",
  "img",
  "figure",
  "figcaption",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
];

/** How wide body images are drawn: full width on phones, the text column otherwise. */
export const BODY_IMAGE_SIZES = "(min-width: 800px) 736px, 100vw";

function positiveInt(value: string | undefined): string | undefined {
  if (!value || !/^\d{1,5}$/.test(value)) return undefined;
  return Number(value) > 0 ? value : undefined;
}

/**
 * @param mode  "store" keeps each image's original address, for saving.
 *              "display" swaps in right-sized copies, for showing a page.
 */
export function sanitizePageHtml(
  source: string,
  mode: "store" | "display" = "display"
): string {
  return sanitizeHtml(source, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ["href", "rel"],
      img: ["src", "srcset", "sizes", "alt", "width", "height", "loading", "decoding"],
      table: ["tabindex"],
      th: ["colspan", "rowspan", "scope"],
      td: ["colspan", "rowspan"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    // Drop the contents of these, not just the tags.
    nonTextTags: ["script", "style", "textarea", "option", "noscript", "iframe"],
    transformTags: {
      h1: "h2",
      h5: "h4",
      h6: "h4",
      table: () => {
        const attribs: Record<string, string> = {};
        if (mode === "display") attribs.tabindex = "0";
        return { tagName: "table", attribs };
      },
      a: (_tagName, attribs) => {
        const href = attribs.href;
        const out: Record<string, string> = {};
        if (href !== undefined) out.href = href;
        if (href && /^https?:\/\//i.test(href)) out.rel = "noopener";
        return { tagName: "a", attribs: out };
      },
      img: (_tagName, attribs) => {
        const src = attribs.src ?? "";
        let allowed = false;
        try {
          allowed = isResizable(new URL(src));
        } catch {
          allowed = false;
        }
        if (!allowed) {
          // exclusiveFilter below removes images left without a source.
          return { tagName: "img", attribs: {} };
        }
        const out: Record<string, string> = { src, alt: attribs.alt ?? "" };
        if (mode === "display") {
          const responsive = responsiveSource(src, BODY_IMAGE_SIZES);
          out.src = responsive.src;
          if (responsive.srcSet) out.srcset = responsive.srcSet;
          if (responsive.sizes) out.sizes = responsive.sizes;
          out.loading = "lazy";
          out.decoding = "async";
        }
        const width = positiveInt(attribs.width);
        const height = positiveInt(attribs.height);
        if (width && height) {
          out.width = width;
          out.height = height;
        }
        return { tagName: "img", attribs: out };
      },
    },
    exclusiveFilter: (frame) =>
      (frame.tag === "img" && !frame.attribs.src) ||
      // An empty link is unreachable and unreadable.
      (frame.tag === "a" && !frame.text.trim() && frame.mediaChildren.length === 0),
  });
}

/** Plain text of a page body, for descriptions and list excerpts. */
export function pageTextExcerpt(html: string, maxLength = 160): string {
  // Put a space at block boundaries so "…end.</p><p>Next…" stays two words.
  const spaced = html.replace(/<(\/?(p|h[1-6]|li|br|div|tr|td|th|blockquote|figcaption))\b/gi, " <$1");
  const text = sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s.,;:!?-]+$/, "")}…`;
}

/** Images in a body that have no text description. Shown to editors as a warning. */
export function imagesMissingAlt(html: string): number {
  let missing = 0;
  sanitizeHtml(html, {
    allowedTags: ["img"],
    allowedAttributes: { img: ["src", "alt"] },
    exclusiveFilter: (frame) => {
      if (frame.tag === "img" && !(frame.attribs.alt ?? "").trim()) missing += 1;
      return false;
    },
  });
  return missing;
}
