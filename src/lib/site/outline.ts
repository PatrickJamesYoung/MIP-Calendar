import { slugifyForSite } from "./slug";

/**
 * Helpers for laying out an editable page: the "On This Page" list built
 * from a page's section headings, and the line breaks of a stacked title.
 */

export interface PageSection {
  /** The heading's anchor, as in /know-your-rights#if-you-are-arrested. */
  id: string;
  /** The heading as plain text. */
  text: string;
}

/** A page gets an "On This Page" list from this many sections up. */
export const MIN_SECTIONS_FOR_CONTENTS = 3;

/**
 * Anchors already used by the header, footer and page furniture. A section
 * heading with the same words gets a numbered anchor instead.
 */
const TAKEN_IDS = [
  "content",
  "main",
  "page-contents",
  "page-contents-heading",
  "more-updates-heading",
  "signup-email",
  "signup-heading",
];

function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Gives every section heading (<h2>) an anchor and lists them in order.
 *
 * Takes HTML that has already been through sanitizePageHtml, which leaves
 * headings without attributes, so a heading can be matched as written. The
 * anchor comes only from slugified text, so it cannot carry markup.
 */
export function outlinePageHtml(cleanHtml: string): { html: string; sections: PageSection[] } {
  const sections: PageSection[] = [];
  const used = new Set(TAKEN_IDS);
  const html = cleanHtml.replace(/<h2>([\s\S]*?)<\/h2>/g, (whole, inner: string) => {
    const text = plainText(inner);
    if (!text) return whole;
    const base = slugifyForSite(text).slice(0, 60).replace(/-+$/, "") || "section";
    let id = base;
    for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
    used.add(id);
    sections.push({ id, text });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  return { html, sections };
}

/** Words a title line should not end on. */
const WEAK_ENDINGS = new Set([
  "a", "an", "and", "at", "for", "from", "in", "of", "on", "or", "the", "to", "with", "&",
]);

/**
 * Splits a page title into lines for the stacked title blocks, so that the
 * blocks come out about the same width and no line ends on a small word
 * ("Planning Protests" / "in Washington, DC").
 *
 * @param maxChars  The longest line that fits one block on a phone.
 */
export function titleLines(title: string, maxChars = 22): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const total = words.join(" ").length;
  const lineCount = Math.min(words.length, Math.max(1, Math.ceil(total / maxChars)));
  if (lineCount === 1) return [words.join(" ")];

  let best: { lines: string[]; cost: number } | null = null;
  const consider = (breaks: number[]) => {
    const lines: string[] = [];
    let from = 0;
    for (const end of [...breaks, words.length]) {
      lines.push(words.slice(from, end).join(" "));
      from = end;
    }
    const longest = Math.max(...lines.map((line) => line.length));
    const shortest = Math.min(...lines.map((line) => line.length));
    let cost = longest * 2 + (longest - shortest);
    for (const end of breaks) {
      if (WEAK_ENDINGS.has(words[end - 1].toLowerCase())) cost += 12;
    }
    if (!best || cost < best.cost) best = { lines, cost };
  };
  // Every way to cut the words into lineCount runs. Titles are short, so
  // this is a few dozen candidates at most.
  const walk = (start: number, breaks: number[]) => {
    if (breaks.length === lineCount - 1) {
      consider(breaks);
      return;
    }
    const remaining = lineCount - 1 - breaks.length;
    for (let at = start + 1; at <= words.length - remaining; at += 1) {
      walk(at, [...breaks, at]);
    }
  };
  walk(0, []);
  return best ? (best as { lines: string[] }).lines : [words.join(" ")];
}
