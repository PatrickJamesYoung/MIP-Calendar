/**
 * Pure helpers for the Congressional and Supreme Court landing pages.
 * Day keys are "YYYY-MM-DD" strings in the calendar's timezone.
 */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function dayNumber(dayKey: string): number {
  const [y, m, d] = dayKey.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** "2027-03" → "March 2027". */
export function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** "2027-03-09" → "March 9". */
export function dayLabel(dayKey: string): string {
  const [, m, d] = dayKey.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/**
 * Collapse the days of one month into ranges of consecutive dates:
 * ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-11"] → "4–6, 11".
 */
export function formatDayRanges(dayKeys: string[]): string {
  const days = [...new Set(dayKeys)].sort();
  const ranges: string[] = [];
  let start = 0;
  for (let i = 1; i <= days.length; i++) {
    if (i < days.length && dayNumber(days[i]) === dayNumber(days[i - 1]) + 1) continue;
    const first = Number(days[start].slice(8));
    const last = Number(days[i - 1].slice(8));
    ranges.push(first === last ? `${first}` : `${first}–${last}`);
    start = i;
  }
  return ranges.join(", ");
}

export interface MonthSchedule {
  monthKey: string;
  label: string;
  /** Formatted day ranges per column, e.g. { house: "4–8, 11–15" }. */
  columns: Record<string, string>;
}

/**
 * Group session days into one row per month with a range string per chamber.
 * Months between the first and last scheduled month that have no days in any
 * column (a recess, such as August) are kept as empty rows so the gap is
 * stated rather than implied.
 */
export function monthlySchedule(
  daysByColumn: Record<string, string[]>
): MonthSchedule[] {
  const months = new Map<string, Record<string, string[]>>();
  for (const [column, days] of Object.entries(daysByColumn)) {
    for (const day of days) {
      const monthKey = day.slice(0, 7);
      const row = months.get(monthKey) ?? {};
      (row[column] ??= []).push(day);
      months.set(monthKey, row);
    }
  }
  const keys = [...months.keys()].sort();
  if (keys.length > 1) {
    let [year, month] = keys[0].split("-").map(Number);
    const last = keys[keys.length - 1];
    for (let guard = 0; guard < 240; guard++) {
      const key = `${year}-${String(month).padStart(2, "0")}`;
      if (key >= last) break;
      if (!months.has(key)) months.set(key, {});
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  }
  return [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, row]) => ({
      monthKey,
      label: monthLabel(monthKey),
      columns: Object.fromEntries(
        Object.entries(row).map(([column, days]) => [column, formatDayRanges(days)])
      ),
    }));
}

/** Docket number from a supremecourt.gov docket link, e.g. "25-1311". */
export function docketNumber(url: string | null | undefined): string | null {
  const match = (url ?? "").match(
    /supremecourt\.gov\/docket\/docketfiles\/html\/public\/([0-9A-Za-z-]+)\.html/i
  );
  return match ? match[1].toUpperCase() : null;
}

/** Case name from an argument title, or null when no case is assigned yet. */
export function caseName(title: string): string | null {
  const match = title.match(/^SCOTUS Oral Argument:\s*(\S.*)$/);
  return match ? match[1].trim() : null;
}
