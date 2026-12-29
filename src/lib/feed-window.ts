/**
 * The calendar feed holds a full year of events. Showing them all at once
 * makes the page more than a hundred screens long, which puts the footer out
 * of reach. These helpers cut the feed into whole days: the first batch holds
 * at least FEED_BATCH events, and each "Show more events" press adds at least
 * FEED_BATCH more. Days are never split.
 */

export const FEED_BATCH = 30;

export interface DayGroup<T> {
  dayKey: string;
  events: T[];
}

export interface FeedWindow<T> {
  /** Day groups to draw. */
  visible: DayGroup<T>[];
  /** Events inside `visible`. */
  shown: number;
  /** Events across every group. */
  total: number;
  /** True when later days are held back. */
  hasMore: boolean;
  /** Key of the last day drawn, or null when there are no events. */
  lastDayKey: string | null;
  /** Key of the first day held back, or null. */
  nextDayKey: string | null;
}

/**
 * Take whole days from the front of `groups` until at least `minEvents`
 * events are included.
 */
export function feedWindow<T>(groups: DayGroup<T>[], minEvents: number): FeedWindow<T> {
  const total = groups.reduce((n, g) => n + g.events.length, 0);
  const wanted = Math.max(1, Math.floor(Number.isFinite(minEvents) ? minEvents : FEED_BATCH));

  let shown = 0;
  let end = 0;
  while (end < groups.length && shown < wanted) {
    shown += groups[end].events.length;
    end += 1;
  }

  const visible = groups.slice(0, end);
  return {
    visible,
    shown,
    total,
    hasMore: end < groups.length,
    lastDayKey: visible.length ? visible[visible.length - 1].dayKey : null,
    nextDayKey: end < groups.length ? groups[end].dayKey : null,
  };
}

/** The event count to ask for after one more press of "Show more events". */
export function nextFeedLimit(shown: number): number {
  return Math.max(0, shown) + FEED_BATCH;
}

/**
 * Read a saved limit back safely. Anything that is not a whole number at or
 * above the first batch falls back to the first batch.
 */
export function readFeedLimit(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= FEED_BATCH && value <= 100000
    ? value
    : FEED_BATCH;
}
