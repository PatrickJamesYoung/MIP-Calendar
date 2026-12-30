"use client";

import { wrapProps } from "@/components/site/page-shell";
import { startTransition, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { OverlayCalendar } from "@/lib/types";
import {
  createCalendarAttacher,
  CALENDAR_EVENTS_ENDPOINT,
  mergeCalendarRows,
  type CalendarEventType,
  type CalendarListRow,
} from "@/lib/calendar-list";
import { NEW_SITE_ENABLED } from "@/lib/site-nav";
import { FeaturedBar } from "./featured-bar";
import { FeedView } from "./feed-view";
import { MonthView } from "./month-view";
import { ThreeDayView } from "./three-day-view";
import { WeekView } from "./week-view";
import { OverlayFilter } from "./overlay-filter";
import { todayYmd } from "@/lib/calendar-utils";

interface CalendarShellProps {
  /** Events without their calendar or type attached; see calendar-list.ts. */
  events: CalendarListRow[];
  overlays: OverlayCalendar[];
  eventTypes: CalendarEventType[];
  /** Passed to FeaturedBar; pages with their own h1 pass 2. */
  featuredHeadingLevel?: 1 | 2;
  /**
   * True when `events` is only the first screen. The shell then fetches the
   * whole calendar in the background and swaps it in.
   */
  loadRest?: boolean;
}

/**
 * The whole calendar, once fetched, kept for the life of the tab. Coming
 * back to the calendar from an event page then shows the full list at once
 * (and the feed can restore its longer length) instead of starting again
 * from the first screen. Refetched when older than five minutes.
 */
let fullRowsCache: { rows: CalendarListRow[]; at: number } | null = null;
const FULL_ROWS_MAX_AGE_MS = 5 * 60 * 1000;

function freshFullRows(): CalendarListRow[] | null {
  if (!fullRowsCache) return null;
  if (Date.now() - fullRowsCache.at > FULL_ROWS_MAX_AGE_MS) return null;
  return fullRowsCache.rows;
}

type RestState = "loading" | "done" | "failed";

type ViewMode = "feed" | "3day" | "week" | "month";

/**
 * Client wrapper that owns filter + view state and passes filtered events
 * down to the featured bar and the currently selected view.
 */
export function CalendarShell({
  events: rows,
  overlays,
  eventTypes,
  featuredHeadingLevel = 1,
  loadRest = false,
}: CalendarShellProps) {
  // The full list replaces the first screen once it arrives. The cache is
  // only ever filled by a fetch in this tab, so it is empty during the first
  // page load and the first render always matches what the server sent.
  const [fullRows, setFullRows] = useState<CalendarListRow[] | null>(() =>
    loadRest ? freshFullRows() : null
  );
  const [restState, setRestState] = useState<RestState>(() =>
    !loadRest || fullRows ? "done" : "loading"
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!loadRest || freshFullRows()) return;
    const controller = new AbortController();
    fetch(CALENDAR_EVENTS_ENDPOINT, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ events?: CalendarListRow[] }>;
      })
      .then((body) => {
        if (!Array.isArray(body.events)) throw new Error("Unexpected response");
        const all = body.events;
        fullRowsCache = { rows: all, at: Date.now() };
        // Not urgent: let typing, scrolling and taps go first.
        startTransition(() => {
          setFullRows(all);
          setRestState("done");
        });
      })
      .catch((e: unknown) => {
        if ((e as { name?: string })?.name === "AbortError") return;
        console.error("[calendar] could not load the full calendar:", e);
        setRestState("failed");
      });
    return () => controller.abort();
  }, [loadRest, attempt]);

  const retryRest = () => {
    setRestState("loading");
    setAttempt((n) => n + 1);
  };

  // Rows sent with the page are newer than a cached full list, so they win
  // where both have the same event.
  const allRows = useMemo(
    () => (fullRows ? mergeCalendarRows(rows, fullRows) : rows),
    [rows, fullRows]
  );
  const attach = useMemo(
    () => createCalendarAttacher(overlays, eventTypes),
    [overlays, eventTypes]
  );
  const events = useMemo(() => attach(allRows), [attach, allRows]);
  const complete = restState === "done";
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Read initial view/anchor from URL so links are shareable.
  // Feed is the default when the user lands with no ?view= param.
  const initialView = (searchParams.get("view") as ViewMode | null) ?? "feed";
  const initialDate = searchParams.get("date") ?? todayYmd();

  const [view, setView] = useState<ViewMode>(
    ["feed", "3day", "week", "month"].includes(initialView) ? initialView : "feed"
  );
  const [anchorYmd, setAnchorYmd] = useState<string>(initialDate);

  // Sync state back to the address bar. This goes straight to the browser's
  // history rather than through the router: the router would ask the server
  // for the whole page again on every view or date change, and the page has
  // nothing new to say. useSearchParams still follows the change.
  // Feed is the default view, so we omit its params from the URL to keep
  // the path clean; other views always carry both params.
  // Preserve the current pathname ("/", "/calendar", "/embed", …) instead
  // of hard-coding "/" — otherwise on /calendar we'd bounce to / which
  // redirects back to /calendar, causing an infinite view-toggle loop.
  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (view === "feed") {
      params.delete("view");
      params.delete("date");
    } else if (view === "week") {
      params.set("view", "week");
      params.delete("date");
    } else {
      params.set("view", view);
      params.set("date", anchorYmd);
    }
    const qs = params.toString();
    const nextUrl = qs ? `${pathname}?${qs}` : pathname;
    // Only replace if the URL would actually change — avoids a redundant
    // navigation on the very first render.
    const currentQs = searchParams.toString();
    const currentUrl = currentQs ? `${pathname}?${currentQs}` : pathname;
    if (nextUrl !== currentUrl) {
      // Hand over our own history values only (the feed's remembered
      // length). The router adds its own bookkeeping; passing its values
      // back would make it treat this as its own call and miss the change.
      const own: Record<string, unknown> = {};
      const current = (window.history.state as Record<string, unknown> | null) ?? {};
      for (const [key, value] of Object.entries(current)) {
        if (!key.startsWith("_")) own[key] = value;
      }
      window.history.replaceState(own, "", nextUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, anchorYmd]);

  // Overlay filter state
  const [visibleOverlayIds, setVisibleOverlayIds] = useState<Set<string>>(
    () => new Set(overlays.filter((o) => o.default_visible).map((o) => o.id))
  );

  const toggleOverlay = (id: string) => {
    setVisibleOverlayIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const setAllOverlays = (visible: boolean) => {
    setVisibleOverlayIds(visible ? new Set(overlays.map((o) => o.id)) : new Set());
  };

  const filteredEvents = useMemo(() => {
    // If an event has no overlay assigned, show it always (safest default).
    return events.filter(
      (e) => !e.overlay_calendar_id || visibleOverlayIds.has(e.overlay_calendar_id)
    );
  }, [events, visibleOverlayIds]);

  // Feed view only shows upcoming; grid views show anything the query returned
  const now = new Date();
  const nowIso = now.toISOString();
  const upcomingEvents = useMemo(
    () => filteredEvents.filter((e) => e.starts_at >= nowIso),
    [filteredEvents, nowIso]
  );

  const featuredEvents = useMemo(
    () =>
      upcomingEvents
        .filter((e) => {
          if (!e.is_featured) return false;
          if (e.featured_until && new Date(e.featured_until) < now) return false;
          return true;
        })
        .sort((a, b) => {
          const aOrder = a.featured_sort_order ?? 999;
          const bOrder = b.featured_sort_order ?? 999;
          if (aOrder !== bOrder) return aOrder - bOrder;
          return a.starts_at.localeCompare(b.starts_at);
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [upcomingEvents]
  );

  // New site only: with every calendar switched off and nothing left to
  // show, say so, rather than "No upcoming events".
  const nothingSelected =
    NEW_SITE_ENABLED &&
    overlays.length > 0 &&
    visibleOverlayIds.size === 0 &&
    filteredEvents.length === 0;

  return (
    <>
      <FeaturedBar events={featuredEvents} headingLevel={featuredHeadingLevel} />

      <main {...wrapProps("var(--max-width-content)", "calendar-scaled flex-1 py-6")}>
        <div className="grid md:grid-cols-[240px_1fr] gap-6">
          <aside className="hidden md:block">
            <div className="sticky top-20 space-y-6">
              <OverlayFilter
                overlays={overlays}
                visibleIds={visibleOverlayIds}
                onToggle={toggleOverlay}
                onSetAll={setAllOverlays}
              />
            </div>
          </aside>

          <div>
            <div className="flex items-center gap-2 mb-4 flex-wrap">
              <ViewButton current={view} value="feed" onClick={setView}>
                Feed
              </ViewButton>
              <ViewButton current={view} value="3day" onClick={setView}>
                3-Day
              </ViewButton>
              <ViewButton current={view} value="week" onClick={setView}>
                Week
              </ViewButton>
              <ViewButton current={view} value="month" onClick={setView}>
                Month
              </ViewButton>

              <div className="flex-1" />
              {/* How many events are listed. Shown once the whole calendar
                  has arrived, so it never flashes the first-screen number.
                  On the new site it appears in Feed only: in the grid views
                  it counted every loaded event, not the days on screen. */}
              {complete && (view === "feed" || !NEW_SITE_ENABLED) && !nothingSelected && (
                <span className="text-xs text-mip-gray-500">
                  {view === "feed" ? upcomingEvents.length : filteredEvents.length} event
                  {(view === "feed" ? upcomingEvents.length : filteredEvents.length) === 1 ? "" : "s"}
                </span>
              )}
            </div>

            {restState === "loading" && view !== "feed" && (
              <p className="mb-3 text-sm text-mip-gray-700" role="status">
                Loading the rest of the calendar…
              </p>
            )}
            {restState === "failed" && (
              <div
                role="alert"
                className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 border border-mip-gray-300 px-4 py-3 text-sm text-mip-gray-900"
                style={{ borderRadius: "var(--radius-button)" }}
              >
                <span>
                  Only the next {rows.length} events loaded. Past dates and later
                  events are missing.
                </span>
                <button
                  type="button"
                  onClick={retryRest}
                  className="font-semibold underline"
                  style={{ color: "var(--color-mip-purple)" }}
                >
                  Try Again
                </button>
              </div>
            )}

            {/* Mobile-only overlay filter (collapsed above the feed) */}
            <details className="md:hidden mb-4 border border-mip-gray-200 rounded p-3">
              <summary className="mip-nav-text cursor-pointer" style={{ color: "var(--color-mip-purple)" }}>
                Filter calendars
              </summary>
              <div className="mt-3">
                <OverlayFilter
                  overlays={overlays}
                  visibleIds={visibleOverlayIds}
                  onToggle={toggleOverlay}
                  onSetAll={setAllOverlays}
                />
              </div>
            </details>

            {nothingSelected ? (
              <div className="py-16 text-center">
                <h2 className="mip-display text-2xl mb-2">No Calendars Selected</h2>
                <p className="text-sm text-mip-gray-700 mb-5">
                  Every calendar is switched off, so there is nothing to show.
                </p>
                <button
                  type="button"
                  onClick={() => setAllOverlays(true)}
                  className="feed-more-button inline-flex min-h-11 items-center justify-center border-2 px-6 py-2.5 text-[15px] font-medium transition-colors"
                  style={{ borderRadius: "var(--radius-button)" }}
                >
                  Show All Calendars
                </button>
              </div>
            ) : (
              <>
                {view === "feed" && <FeedView events={upcomingEvents} complete={complete} />}
                {view === "3day" && (
                  <ThreeDayView
                    events={filteredEvents}
                    anchorYmd={anchorYmd}
                    onAnchorChange={setAnchorYmd}
                  />
                )}
                {view === "week" && (
                  <WeekView
                    events={filteredEvents}
                    anchorYmd={anchorYmd}
                    onAnchorChange={setAnchorYmd}
                  />
                )}
                {view === "month" && (
                  <MonthView
                    events={filteredEvents}
                    anchorYmd={anchorYmd}
                    onAnchorChange={setAnchorYmd}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </>
  );
}

function ViewButton({
  current,
  value,
  onClick,
  children,
}: {
  current: ViewMode;
  value: ViewMode;
  onClick: (v: ViewMode) => void;
  children: React.ReactNode;
}) {
  const active = current === value;
  return (
    <button
      type="button"
      onClick={() => onClick(value)}
      aria-pressed={active}
      className="mip-button-text px-3 py-1.5 transition-colors"
      style={{
        borderRadius: "var(--radius-button)",
        backgroundColor: active ? "var(--color-mip-purple)" : "transparent",
        color: active ? "var(--color-mip-white)" : "var(--color-mip-gray-700)",
      }}
    >
      {children}
    </button>
  );
}
