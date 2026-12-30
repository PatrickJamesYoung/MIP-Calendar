import { describe, expect, it } from "vitest";
import { sanitizePageHtml } from "./html";
import { groupUpdatesByYear } from "@/components/site/updates-list";
import { outlinePageHtml, titleLines } from "./outline";

describe("page sections", () => {
  it("gives each section heading an anchor and lists them in order", () => {
    const { html, sections } = outlinePageHtml(
      "<h2>Before You Go</h2><p>Text</p><h3>Smaller</h3><h2>If You Are Arrested</h2>"
    );
    expect(sections).toEqual([
      { id: "before-you-go", text: "Before You Go" },
      { id: "if-you-are-arrested", text: "If You Are Arrested" },
    ]);
    expect(html).toBe(
      '<h2 id="before-you-go">Before You Go</h2><p>Text</p><h3>Smaller</h3><h2 id="if-you-are-arrested">If You Are Arrested</h2>'
    );
  });

  it("numbers repeated headings and headings that match a page anchor", () => {
    const { sections } = outlinePageHtml("<h2>Permits</h2><h2>Permits</h2><h2>Main</h2>");
    expect(sections.map((s) => s.id)).toEqual(["permits", "permits-2", "main-2"]);
  });

  it("reads through formatting and entities, and skips empty headings", () => {
    const { html, sections } = outlinePageHtml(
      "<h2><strong>Police &amp; Courts</strong></h2><h2> </h2><h2>¿?</h2>"
    );
    expect(sections).toEqual([
      { id: "police-courts", text: "Police & Courts" },
      { id: "section", text: "¿?" },
    ]);
    expect(html).toContain('<h2 id="police-courts"><strong>Police &amp; Courts</strong></h2>');
    expect(html).toContain("<h2> </h2>");
  });

  it("cannot be used to add markup, since anchors come from slugified text", () => {
    const clean = sanitizePageHtml('<h2 id="x" onclick="alert(1)">A "quoted" <em>title</em></h2>');
    const { html } = outlinePageHtml(clean);
    expect(html).toBe('<h2 id="a-quoted-title">A "quoted" <em>title</em></h2>');
  });

  it("leaves a body without section headings alone", () => {
    const body = "<p>Just a paragraph.</p><h3>Small heading</h3>";
    expect(outlinePageHtml(body)).toEqual({ html: body, sections: [] });
  });
});

describe("stacked title lines", () => {
  it("keeps a short title on one line", () => {
    expect(titleLines("About Us")).toEqual(["About Us"]);
    expect(titleLines("  Updates ")).toEqual(["Updates"]);
    expect(titleLines("")).toEqual([]);
  });

  it("splits a long title into even lines that do not end on a small word", () => {
    expect(titleLines("Planning Protests in Washington, DC")).toEqual([
      "Planning Protests",
      "in Washington, DC",
    ]);
    expect(titleLines("Know Your Rights in the Streets")).toEqual([
      "Know Your Rights",
      "in the Streets",
    ]);
    expect(titleLines("Organizing Principles for Folks Visiting DC")).toEqual([
      "Organizing Principles",
      "for Folks Visiting DC",
    ]);
    expect(titleLines("Movement Calendar Submission Guidelines")).toEqual([
      "Movement Calendar",
      "Submission Guidelines",
    ]);
  });

  it("uses more lines for a longer title", () => {
    const lines = titleLines("The Road Ahead: Organizing Through a Second Trump Term");
    expect(lines.length).toBe(3);
    expect(lines.join(" ")).toBe("The Road Ahead: Organizing Through a Second Trump Term");
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(24);
  });

  it("never breaks inside a word", () => {
    expect(titleLines("Supercalifragilisticexpialidocious")).toEqual([
      "Supercalifragilisticexpialidocious",
    ]);
  });
});

describe("updates grouped by year", () => {
  it("keeps the order and starts a new group when the year changes", () => {
    const groups = groupUpdatesByYear([
      { id: "c", published_at: "2026-08-12T15:00:00Z" },
      { id: "b", published_at: "2026-01-01T03:00:00Z" },
      { id: "a", published_at: "2025-06-17T15:00:00Z" },
    ]);
    // 3 AM UTC on January 1 is still December 31 in Washington.
    expect(groups.map((g) => [g.year, g.updates.map((u) => u.id)])).toEqual([
      ["2026", ["c"]],
      ["2025", ["b", "a"]],
    ]);
    expect(groupUpdatesByYear([])).toEqual([]);
  });
});
