"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CalendarListEvent } from "@/lib/calendar-list";
import { EventCard } from "./event-card";
import { groupByDay, dayKeyInTz } from "@/lib/utils";
import { FEED_BATCH, feedWindow, nextFeedLimit, readFeedLimit } from "@/lib/feed-window";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";

interface FeedViewProps {
  events: CalendarListEvent[];
  /**
   * False while the rest of the calendar is still on its way. Until then
   * the list is only the first screen, so the total is left unsaid.
   */
  complete?: boolean;
}

/**
 * How many events the feed is showing, remembered on the browser's history
 * entry for this page. Someone who presses "Show more events", opens an
 * event, and then goes Back lands on the same list at the same place rather
 * than on a shorter list scrolled to the wrong spot. A fresh visit starts
 * from the first batch.
 */
const HISTORY_KEY = "mipFeedLimit";

function readHistoryLimit(): number {
  if (typeof window === "undefined") return FEED_BATCH;
  try {
    return readFeedLimit((window.history.state as Record<string, unknown> | null)?.[HISTORY_KEY]);
  } catch {
    return FEED_BATCH;
  }
}

function writeHistoryLimit(limit: number) {
  try {
    const state = (window.history.state as Record<string, unknown> | null) ?? {};
    if (state[HISTORY_KEY] === limit) return;
    window.history.replaceState({ ...state, [HISTORY_KEY]: limit }, "");
  } catch {
    // History can be unavailable inside some embeds; the list still works.
  }
}

function createLimitStore() {
  let limit = readHistoryLimit();
  const listeners = new Set<() => void>();
  return {
    get: () => limit,
    getServer: () => FEED_BATCH,
    set(next: number) {
      limit = next;
      writeHistoryLimit(next);
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * Luma-inspired feed: grouped-by-day rows with a serif day header on the
 * left and event rows to the right. Uses Playfair Display for the day
 * number and Montserrat for everything else.
 */
export function FeedView({ events, complete = true }: FeedViewProps) {
  const [store] = useState(createLimitStore);
  const limit = useSyncExternalStore(store.subscribe, store.get, store.getServer);
  const { visible: groups, shown, total, hasMore, lastDayKey, nextDayKey } = feedWindow(
    groupByDay(events),
    limit
  );

  // The router rewrites the history entry from time to time. Put the limit
  // back if it has been dropped, so Back still restores the longer list.
  useEffect(() => {
    if (limit > FEED_BATCH) writeHistoryLimit(limit);
  });

  // After "Show more events", move keyboard focus to the first new day so
  // keyboard and screen-reader users continue from where the list grew.
  const focusDayKey = useRef<string | null>(null);
  useEffect(() => {
    if (!focusDayKey.current) return;
    const heading = document.getElementById(`day-${focusDayKey.current}`);
    focusDayKey.current = null;
    heading?.focus({ preventScroll: true });
  }, [limit]);

  function showMore() {
    focusDayKey.current = nextDayKey;
    store.set(nextFeedLimit(shown));
  }

  const lastDayLabel = lastDayKey
    ? (() => {
        const [y, m, d] = lastDayKey.split("-").map(Number);
        return new Date(y, m - 1, d, 12).toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
        });
      })()
    : null;

  const today = dayKeyInTz(new Date().toISOString());
  const tomorrow = dayKeyInTz(new Date(Date.now() + 86400000).toISOString());

  return (
    <div className="space-y-10">
      {groups.map(({ dayKey, events }) => {
        // Parse the YYYY-MM-DD key as a local date at noon to avoid TZ off-by-one.
        const [yy, mm, dd] = dayKey.split("-").map(Number);
        const displayDate = new Date(yy, mm - 1, dd, 12);

        const isToday = dayKey === today;
        const isTomorrow = dayKey === tomorrow;

        const dayNumber = displayDate.getDate();
        const weekday = displayDate.toLocaleDateString("en-US", {
          weekday: "long",
        });
        const monthShort = displayDate.toLocaleDateString("en-US", {
          month: "short",
        });
        const monthLong = displayDate.toLocaleDateString("en-US", {
          month: "long",
        });

        return (
          <section key={dayKey} aria-labelledby={`day-${dayKey}`}>
            <div className="grid md:grid-cols-[120px_minmax(0,1fr)] gap-4 md:gap-8">
              {/* Day header (Luma-style: big serif day number + weekday) */}
              <div className="md:sticky md:top-20 md:self-start">
                <div className="flex md:flex-col items-baseline md:items-start gap-3 md:gap-0 pb-2 md:pb-0 border-b md:border-b-0 border-mip-gray-200">
                  <div className="flex items-baseline gap-2">
                    <span
                      className="mip-display text-4xl md:text-5xl leading-none"
                      style={{ color: "var(--color-mip-black)" }}
                    >
                      {dayNumber}
                    </span>
                    <span
                      className="mip-eyebrow"
                      style={{ color: "var(--color-mip-gray-500)" }}
                    >
                      {monthShort}
                    </span>
                  </div>
                  {/* A real heading so screen-reader users can jump from
                      day to day; event titles below are h3. */}
                  <h2
                    className="feed-day-heading text-sm font-semibold mt-0 md:mt-1"
                    style={{ color: "var(--color-mip-purple)" }}
                    id={`day-${dayKey}`}
                    tabIndex={-1}
                    aria-label={`${
                      isToday ? "Today, " : isTomorrow ? "Tomorrow, " : ""
                    }${weekday}, ${monthLong} ${dayNumber}`}
                  >
                    {isToday ? "Today" : isTomorrow ? "Tomorrow" : weekday}
                  </h2>
                </div>
              </div>

              {/* Event rows for this day */}
              <div className="space-y-3">
                {events.map((event) => (
                  <EventCard key={event.id} event={event} />
                ))}
              </div>
            </div>
          </section>
        );
      })}

      {total > 0 && (
        <div className="flex flex-col items-center gap-3 border-t border-mip-gray-200 pt-8 text-center">
          <p className="text-sm text-mip-gray-700" role="status" aria-live="polite">
            {!complete
              ? `Showing ${shown} event${shown === 1 ? "" : "s"}, through ${lastDayLabel}. Loading more…`
              : hasMore
                ? `Showing ${shown} of ${total} events, through ${lastDayLabel}.`
                : `Showing all ${total} event${total === 1 ? "" : "s"}.`}
          </p>
          {hasMore && (
            <button
              type="button"
              onClick={showMore}
              className="feed-more-button inline-flex min-h-11 items-center justify-center border-2 px-6 py-2.5 text-[15px] font-medium transition-colors"
              style={{ borderRadius: "var(--radius-button)" }}
            >
              {NEW_SITE_ENABLED ? "Show More Events" : "Show more events"}
            </button>
          )}
        </div>
      )}

      {events.length === 0 && complete && (
        <div className="text-center py-16 text-mip-gray-500">
          <p className="mip-display text-2xl mb-2">No upcoming events</p>
          <p className="text-sm">Check back soon or submit an event to get it on the calendar.</p>
        </div>
      )}
    </div>
  );
}
