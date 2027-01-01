/**
 * Public Daybook page: which editions are shown, and whether the stored email
 * HTML is safe to place on a web page.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildComposition, type SourceRecord } from "@/lib/daybook/build";
import {
  editionHeading,
  etDate,
  groupByMonth,
  publishedEditions,
  webHtml,
  type PublicDraftRow,
  type PublicRunRow,
} from "@/lib/daybook/public";
import { renderEmailHtml } from "@/lib/daybook/render";
import { SOURCE_KEYS, type SourceKey, type SpecialNote } from "@/lib/daybook/types";

const SAMPLE = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "fixtures/daybook-source-payloads.json"), "utf8"),
) as Record<SourceKey, { items: Record<string, unknown>[] }>;

function sources() {
  const out: Partial<Record<SourceKey, SourceRecord>> = {};
  for (const key of SOURCE_KEYS) out[key] = { ok: true, payload: SAMPLE[key] };
  return out;
}

const NOTE: SpecialNote = {
  headline: "Year-end drive <b>now</b>",
  body: "We run this on **small gifts**.\n\nRead [the plan](https://example.org/plan).",
  button_label: "Donate",
  button_url: "https://example.org/donate?x=1&y=2",
};

function email(edition: "daybook" | "weekly", note: SpecialNote | null = null) {
  return renderEmailHtml(buildComposition({ publication_date: "2026-12-28", edition, sources: sources(), note }).composition);
}

const START = "2026-12-30";
// 6:15 AM Eastern on the given day (EST, UTC-5).
const morning = (date: string, hhmm = "11:15") => `${date}T${hhmm}:00Z`;
const run = (id: string, date: string, started = morning(date), edition: "daybook" | "weekly" = "daybook"): PublicRunRow => ({
  id,
  publication_date: date,
  edition,
  started_at: started,
});
const draft = (run_id: string, passed: unknown = true, subject: string | null = `Subject ${run_id}`): PublicDraftRow => ({
  run_id,
  subject,
  passed,
});

describe("etDate", () => {
  it("gives the Eastern calendar day, not the UTC one", () => {
    expect(etDate("2026-12-31T03:30:00Z")).toBe("2026-12-30");
    expect(etDate("2026-12-30T11:15:00Z")).toBe("2026-12-30");
    expect(etDate("not a date")).toBeNull();
  });
});

describe("publishedEditions", () => {
  it("shows a passing draft built on its own day, sent or not", () => {
    const out = publishedEditions([run("a", "2026-12-30")], [draft("a")], "2026-12-30", START);
    expect(out).toEqual([{ date: "2026-12-30", edition: "daybook", run_id: "a", subject: "Subject a" }]);
  });

  it("leaves out drafts that failed a check or have no draft at all", () => {
    const runs = [run("a", "2026-12-30"), run("b", "2026-12-31"), run("c", "2027-01-01")];
    const drafts = [draft("a", false), draft("b", null)];
    expect(publishedEditions(runs, drafts, "2027-01-04", START)).toEqual([]);
  });

  it("leaves out an edition built on a different day (tests and re-runs)", () => {
    const early = run("a", "2026-12-31", morning("2026-12-30"));
    const late = run("b", "2026-12-30", morning("2026-12-31"));
    expect(publishedEditions([early, late], [draft("a"), draft("b")], "2027-01-04", START)).toEqual([]);
  });

  it("leaves out future dates and dates before the start", () => {
    const runs = [run("old", "2026-12-29"), run("ok", "2026-12-30"), run("future", "2026-12-31")];
    const drafts = [draft("old"), draft("ok"), draft("future")];
    expect(publishedEditions(runs, drafts, "2026-12-30", START).map((e) => e.run_id)).toEqual(["ok"]);
  });

  it("uses the newest passing run when a day has several", () => {
    const runs = [run("first", "2026-12-30", morning("2026-12-30", "11:15")), run("second", "2026-12-30", morning("2026-12-30", "14:00"))];
    const out = publishedEditions(runs, [draft("first"), draft("second")], "2026-12-30", START);
    expect(out.map((e) => e.run_id)).toEqual(["second"]);
  });

  it("keeps a good edition up when a later run for that day fails", () => {
    const runs = [run("good", "2026-12-30", morning("2026-12-30", "11:15")), run("bad", "2026-12-30", morning("2026-12-30", "14:00"))];
    const out = publishedEditions(runs, [draft("good"), draft("bad", false)], "2026-12-30", START);
    expect(out.map((e) => e.run_id)).toEqual(["good"]);
  });

  it("lists newest first and keeps the Sunday planner separate from a Daybook", () => {
    const runs = [
      run("d30", "2026-12-30"),
      run("w3", "2027-01-03", morning("2027-01-03", "12:00"), "weekly"),
      run("d4", "2027-01-04"),
    ];
    const out = publishedEditions(runs, runs.map((r) => draft(r.id)), "2027-01-04", START);
    expect(out.map((e) => `${e.date} ${e.edition}`)).toEqual(["2027-01-04 daybook", "2027-01-03 weekly", "2026-12-30 daybook"]);
  });

  it("falls back to the edition name when the subject is blank", () => {
    const out = publishedEditions([run("a", "2026-12-30")], [draft("a", true, "  ")], "2026-12-30", START);
    expect(out[0].subject).toBe("DC Daybook");
  });
});

describe("headings and archive grouping", () => {
  it("names a Daybook by its day and a planner by its week", () => {
    expect(editionHeading({ date: "2027-01-05", edition: "daybook" })).toBe("Tuesday, January 5, 2027");
    expect(editionHeading({ date: "2027-01-03", edition: "weekly" })).toBe("Week of January 3, 2027");
  });

  it("groups the archive by month, newest month first", () => {
    const list = ["2027-01-04", "2027-01-01", "2026-12-31", "2026-12-30"].map((date) => ({
      date,
      edition: "daybook" as const,
      run_id: date,
      subject: date,
    }));
    const groups = groupByMonth(list);
    expect(groups.map((g) => `${g.month}:${g.items.length}`)).toEqual(["January 2027:2", "December 2026:2"]);
  });
});

describe("webHtml", () => {
  it("accepts what the renderer produces, for both editions and with a note", () => {
    for (const html of [email("daybook"), email("weekly"), email("daybook", NOTE)]) {
      const out = webHtml(html);
      expect(out.ok, out.ok ? "" : out.reason).toBe(true);
      if (!out.ok) continue;
      expect(out.html).not.toMatch(/<(html|head|body|style|meta|title)\b/i);
      expect(out.html).toContain("Movement Calendar");
      expect(out.html).toContain("var(--font-work-sans-text),'Work Sans',");
      expect(out.html).not.toContain("Montserrat");
      expect(out.html).not.toMatch(/<a (?!target="_blank" rel="noopener noreferrer" )/);
    }
  });

  it("still shows editions stored before the December 2026 style guide", () => {
    const old = `<html><body><h2 style="font-family:'Montserrat',Arial,Helvetica,sans-serif">Weather</h2></body></html>`;
    const out = webHtml(old);
    expect(out.ok && out.html).toContain("var(--font-montserrat),'Montserrat',");
  });

  it("keeps note text escaped", () => {
    const out = webHtml(email("daybook", NOTE));
    expect(out.ok && out.html.includes("Year-end drive &lt;b&gt;now&lt;/b&gt;")).toBe(true);
  });

  const wrap = (inner: string) => `<html><head><title>x</title></head><body><div>${inner}</div></body></html>`;
  const refused: [string, string][] = [
    ["a script tag", "<script>alert(1)</script>"],
    ["an image", '<img src="https://example.org/x.png">'],
    ["an iframe", '<iframe src="https://example.org"></iframe>'],
    ["a style block", "<style>a{color:red}</style>"],
    ["an event handler", '<a href="https://example.org" onclick="x()">x</a>'],
    ["a javascript link", '<a href="javascript:alert(1)">x</a>'],
    ["a data link", '<a href="data:text/html,x">x</a>'],
    ["a style that loads a file", '<div style="background:url(https://example.org/x)">x</div>'],
    ["a comment", "<!-- hidden -->"],
    ["an unquoted attribute", "<a href=https://example.org>x</a>"],
    ["a single-quoted attribute", "<a href='https://example.org'>x</a>"],
    ["a stray angle bracket", "<div>1 < 2</div>"],
    ["a form", '<form action="https://example.org"><input name="q"></form>'],
  ];
  for (const [label, inner] of refused) {
    it(`refuses ${label}`, () => {
      expect(webHtml(wrap(inner)).ok).toBe(false);
    });
  }

  it("refuses an empty body", () => {
    expect(webHtml("<html><body>  </body></html>")).toEqual({ ok: false, reason: "empty" });
  });
});
