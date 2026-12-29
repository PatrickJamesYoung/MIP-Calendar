import { describe, expect, it } from "vitest";
import { FEED_BATCH, feedWindow, nextFeedLimit, readFeedLimit } from "./feed-window";

function days(...counts: number[]) {
  return counts.map((n, i) => ({
    dayKey: `2027-01-${String(i + 1).padStart(2, "0")}`,
    events: Array.from({ length: n }, (_, j) => ({ id: `${i}-${j}` })),
  }));
}

describe("feedWindow", () => {
  it("returns an empty window when there are no events", () => {
    const w = feedWindow([], FEED_BATCH);
    expect(w).toMatchObject({ visible: [], shown: 0, total: 0, hasMore: false, lastDayKey: null, nextDayKey: null });
  });

  it("shows everything when the feed is shorter than one batch", () => {
    const w = feedWindow(days(3, 2, 4), 30);
    expect(w.visible).toHaveLength(3);
    expect(w).toMatchObject({ shown: 9, total: 9, hasMore: false, lastDayKey: "2027-01-03", nextDayKey: null });
  });

  it("stops at the end of the day that reaches the limit, never mid-day", () => {
    const w = feedWindow(days(4, 4, 4, 4), 6);
    expect(w.visible.map((g) => g.dayKey)).toEqual(["2027-01-01", "2027-01-02"]);
    expect(w).toMatchObject({ shown: 8, total: 16, hasMore: true, lastDayKey: "2027-01-02", nextDayKey: "2027-01-03" });
    expect(w.visible[1].events).toHaveLength(4);
  });

  it("has nothing held back when the limit lands exactly on the last day", () => {
    const w = feedWindow(days(5, 5), 10);
    expect(w).toMatchObject({ shown: 10, total: 10, hasMore: false });
  });

  it("always shows at least the first day, even for a nonsense limit", () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const w = feedWindow(days(2, 2), bad);
      expect(w.visible.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("grows by at least one batch per press until everything is shown", () => {
    const groups = days(...Array.from({ length: 60 }, (_, i) => (i % 5) + 1));
    let limit = FEED_BATCH;
    let w = feedWindow(groups, limit);
    let presses = 0;
    while (w.hasMore) {
      const before = w.shown;
      limit = nextFeedLimit(w.shown);
      w = feedWindow(groups, limit);
      expect(w.shown - before).toBeGreaterThanOrEqual(Math.min(FEED_BATCH, w.total - before));
      presses += 1;
      expect(presses).toBeLessThan(100);
    }
    expect(w.shown).toBe(w.total);
  });

  it("keeps the same limit meaningful when a filter removes events", () => {
    const all = feedWindow(days(10, 10, 10, 10), 20);
    expect(all.visible).toHaveLength(2);
    const filtered = feedWindow(days(2, 2, 10, 10), 20);
    expect(filtered.visible).toHaveLength(4);
    expect(filtered.shown).toBe(24);
  });
});

describe("readFeedLimit", () => {
  it("accepts whole numbers at or above the first batch", () => {
    expect(readFeedLimit(FEED_BATCH)).toBe(FEED_BATCH);
    expect(readFeedLimit(92)).toBe(92);
  });
  it("falls back to the first batch for anything else", () => {
    for (const bad of [undefined, null, "60", 12.5, 3, -1, Number.NaN, 1e9, {}]) {
      expect(readFeedLimit(bad)).toBe(FEED_BATCH);
    }
  });
});
