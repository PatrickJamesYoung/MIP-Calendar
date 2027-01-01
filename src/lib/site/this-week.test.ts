import { expect, it } from "vitest";
import { weekWindow } from "./this-week";

it("uses DC dates at year end, not the server timezone", () => {
  const week = weekWindow(new Date("2027-01-01T04:50:00Z"));
  expect(week.days.map(d => d.key)).toEqual([
    "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03",
    "2027-01-04", "2027-01-05", "2027-01-06",
  ]);
  expect(week.weekend).toBe("2027-01-02");
});

it("points at the current weekend even on Sunday", () => {
  for (const day of ["02", "03"]) {
    const week = weekWindow(new Date("2027-01-" + day + "T15:00:00Z"));
    expect(week.weekend).toBe(week.days[0].key);
  }
});

it("spans seven local dates when clocks change", () => {
  const week = weekWindow(new Date("2027-03-12T18:00:00Z"));
  expect(week.start).toBe("2027-03-12T05:00:00.000Z");
  expect(week.end).toBe("2027-03-19T04:00:00.000Z");
});
