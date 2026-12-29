/**
 * Pre-send validation. This is the ONLY thing that stands between a bad
 * draft and subscriber inboxes. Every check here is deterministic — no
 * LLM in this path. If ANY check fails, the run is marked `blocked` and
 * `/api/daybook/send` refuses to call Buttondown.
 *
 * Add new checks liberally. False positives are fine; a false negative
 * (bad draft sent to subscribers) is the failure mode that killed the
 * Perplexity version.
 */

import type { DaybookComposition } from "./types";
import type { SectionCount } from "./build";
import { renderNoteBlock } from "./render";
import { noteLabel } from "./note";

export type ValidationCheck = {
  name: string;
  ok: boolean;
  detail?: string;
};

export type ValidationReport = {
  passed: boolean;
  checks: ValidationCheck[];
  /**
   * Per-section record of what the sources returned and what went into the
   * draft, so a reviewer can see which sections were left out and why.
   * Absent on drafts composed before 2026-12 (the LLM-composed ones).
   */
  sections?: SectionCount[];
};

const PLACEHOLDER_PATTERNS = [
  /\{\{[^}]+\}\}/,                    // {{ template }}
  /\bTODO\b/i,
  /\bundefined\b/,
  /\[object Object\]/,
  /\bNaN\b/,
  /^null$/im,
];

export function validateDraft(args: {
  composition: DaybookComposition;
  html: string;
  subject: string;
  archiveUrlResolves: boolean;      // caller does HEAD check before invoking
  movementCalendarSourceCount: number;
  sections?: SectionCount[];        // from buildComposition()
  /**
   * Set by the compose route when a special note for this date could not
   * be read or failed its checks. The note was written for this one date
   * and cannot go out later, so the run is held for a person instead of
   * publishing without it.
   */
  noteProblem?: string;
}): ValidationReport {
  const { composition, html, subject, archiveUrlResolves, movementCalendarSourceCount, sections, noteProblem } = args;
  const checks: ValidationCheck[] = [];

  // A special note is a person's own words. The leaked-placeholder scan
  // below looks for machine leftovers ("undefined", "TODO"), and "todo"
  // is also an ordinary Spanish word, so the note's block is left out of
  // that scan. The note has its own check (12).
  const noteBlock = composition.note ? renderNoteBlock(composition.note) : "";
  const machineHtml = noteBlock ? html.replace(noteBlock, "") : html;

  // 1. Subject line dated correctly and non-empty.
  checks.push({
    name: "subject_present",
    ok: subject.trim().length > 0,
  });
  checks.push({
    name: "subject_includes_date",
    ok: subject.includes(formatSubjectDate(composition.publication_date)),
    detail: `expected date fragment "${formatSubjectDate(composition.publication_date)}" in subject "${subject}"`,
  });

  // 2. No template placeholders leaked into rendered HTML.
  for (const pat of PLACEHOLDER_PATTERNS) {
    const m = machineHtml.match(pat);
    checks.push({
      name: `no_placeholder_${pat.source.slice(0, 20)}`,
      ok: !m,
      detail: m ? `matched at ${m.index}: ${m[0]}` : undefined,
    });
  }

  // 3. Movement calendar count matches source.
  checks.push({
    name: "movement_calendar_count_matches_source",
    ok: composition.movement_calendar.length === movementCalendarSourceCount,
    detail: `composed=${composition.movement_calendar.length} source=${movementCalendarSourceCount}`,
  });

  // 4. Archive URL must resolve. Caller does the HEAD check.
  checks.push({
    name: "archive_url_resolves",
    ok: archiveUrlResolves,
  });

  // 5. HTML size sanity — reject anything absurdly small or huge.
  const bytes = new TextEncoder().encode(html).length;
  checks.push({
    name: "html_size_sane",
    ok: bytes >= 500 && bytes <= 500_000,
    detail: `bytes=${bytes}`,
  });

  // 6. Empty-but-nonzero sections should never render header-with-no-items.
  // The renderer is responsible for dropping empty sections; this catches
  // regressions where an empty section leaks through with a header.
  // Two shapes: a heading closed straight into its wrapper, and (the card
  // layout) a heading row followed by nothing but spacer rows.
  const emptySectionLeak =
    /<h[1-3][^>]*>[^<]*<\/h[1-3]>\s*<\/(?:div|section)>/i.test(html) ||
    /<h[1-3][^>]*>[^<]*<\/h[1-3]>\s*<\/td>\s*<\/tr>\s*(?:<tr>\s*<td[^>]*>(?:&nbsp;|\s)*<\/td>\s*<\/tr>\s*)*<\/table>/i.test(html);
  checks.push({
    name: "no_empty_section_headers",
    ok: !emptySectionLeak,
  });

  // 7. Weather MUST NOT appear in Notion mirror path — but the mirror is a
  // separate renderer, so this check is deferred to the mirror step.
  // Weather is also deliberately not counted in has_content below: a
  // briefing with a forecast and nothing else still needs a person.

  // 8. The briefing has something in it. A day where every section is
  // empty or failed should be looked at by a person, not mailed.
  const totalItems =
    composition.movement_calendar.length +
    composition.alert_dc.length +
    composition.press_gallery.length +
    composition.congress.length +
    composition.scotus.length +
    composition.white_house.length +
    composition.mayor.length +
    composition.dc_council.length;
  checks.push({
    name: "has_content",
    ok: totalItems > 0,
    detail: `items=${totalItems}`,
  });

  if (sections) {
    // 9. A section is either carried over whole or left out whole. A
    // partial section would mean events silently went missing.
    const partial = sections.filter((s) => s.composed !== 0 && s.composed !== s.source);
    checks.push({
      name: "no_partial_sections",
      ok: partial.length === 0,
      detail: partial.length
        ? partial.map((s) => `${s.section}: composed=${s.composed} source=${s.source}`).join("; ")
        : undefined,
    });

    // 10. What the section report says was composed is what is actually
    // in the draft.
    const mismatched = sections.filter((s) => composition[s.section].length !== s.composed);
    checks.push({
      name: "sections_match_report",
      ok: mismatched.length === 0,
      detail: mismatched.length
        ? mismatched.map((s) => `${s.section}: draft=${composition[s.section].length} report=${s.composed}`).join("; ")
        : undefined,
    });

    // 11. Sections left out because the source failed or returned
    // something unreadable. This does NOT block the send (the standing
    // rule is to omit a failed section and publish the rest); it is
    // listed so the omission is visible to whoever reviews the draft.
    const omitted = sections.filter((s) =>
      s.status === "source_failed" || s.status === "bad_payload" || s.status === "bad_items",
    );
    checks.push({
      name: "sections_omitted_for_errors",
      ok: true,
      detail: omitted.length
        ? omitted.map((s) => `${s.section} (${s.status}${s.detail ? `: ${s.detail}` : ""})`).join("; ")
        : "none",
    });
  }

  // 12. Special note. If one is assigned to this date it must be in the
  // email, whole, above the first section. If one exists but could not
  // be used, hold the run.
  if (noteProblem) {
    checks.push({ name: "special_note", ok: false, detail: noteProblem });
  } else if (composition.note) {
    const at = html.indexOf(noteBlock);
    const firstSection = html.indexOf("<h2");
    const onTop = at !== -1 && (firstSection === -1 || at < firstSection);
    checks.push({
      name: "special_note",
      ok: onTop,
      detail: onTop
        ? `included: ${noteLabel(composition.note)}`
        : at === -1
          ? "a note is assigned to this date but is not in the email"
          : "the note is in the email but not at the top",
    });
  } else {
    checks.push({ name: "special_note", ok: true, detail: "none for this date" });
  }

  const passed = checks.every((c) => c.ok);
  return sections ? { passed, checks, sections } : { passed, checks };
}

function formatSubjectDate(iso: string): string {
  // "2026-09-22" -> "September 22, 2026"
  const [y, m, d] = iso.split("-").map(Number);
  const names = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  return `${names[m - 1]} ${d}, ${y}`;
}
