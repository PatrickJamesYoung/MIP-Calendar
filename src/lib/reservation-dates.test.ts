import { describe, expect, it } from "vitest";
import {
  checkGearDates,
  checkSpaceDates,
  dcLocalDateTime,
  earliestStart,
  plainFieldProblem,
} from "./reservation-dates";

// Noon in Washington on 16 March 2027 (daylight time, UTC-4).
const NOW = new Date("2027-03-16T16:00:00Z");

describe("dcLocalDateTime", () => {
  it("gives Washington wall-clock time", () => {
    expect(dcLocalDateTime(NOW)).toBe("2027-03-16T12:00");
    // Winter: UTC-5.
    expect(dcLocalDateTime(new Date("2027-01-05T04:30:00Z"))).toBe("2027-01-04T23:30");
  });

  it("writes midnight as 00, not 24", () => {
    expect(dcLocalDateTime(new Date("2027-03-16T04:00:00Z"))).toBe("2027-03-16T00:00");
  });
});

describe("earliestStart", () => {
  it("adds the notice period", () => {
    expect(earliestStart(48, NOW)).toBe("2027-03-18T12:00");
  });
});

describe("checkGearDates", () => {
  it("accepts a pickup with enough notice and a later return", () => {
    expect(checkGearDates("2027-03-18T12:00", "2027-03-19T12:00", 48, NOW)).toBeNull();
  });

  it("rejects a pickup inside the notice period", () => {
    const problem = checkGearDates("2027-03-18T11:59", "2027-03-19T12:00", 48, NOW);
    expect(problem?.field).toBe("pickup_at");
    expect(problem?.message).toContain("48 hours");
  });

  it("rejects a return at or before pickup", () => {
    expect(checkGearDates("2027-03-20T12:00", "2027-03-20T12:00", 48, NOW)?.field).toBe("return_at");
    expect(checkGearDates("2027-03-20T12:00", "2027-03-19T12:00", 48, NOW)?.field).toBe("return_at");
  });

  it("rejects missing values", () => {
    expect(checkGearDates("", "2027-03-19T12:00", 48, NOW)?.field).toBe("pickup_at");
    expect(checkGearDates("2027-03-20T12:00", "", 48, NOW)?.field).toBe("return_at");
  });
});

describe("checkSpaceDates", () => {
  const good = {
    loadIn: "2027-03-17T17:00",
    eventStart: "2027-03-17T18:00",
    eventEnd: "2027-03-17T20:00",
    loadOut: "2027-03-17T21:00",
  };

  it("accepts times in order", () => {
    expect(checkSpaceDates(good, NOW)).toBeNull();
    // Load-in and event start may coincide, as may event end and load-out.
    expect(
      checkSpaceDates({ ...good, loadIn: good.eventStart, loadOut: good.eventEnd }, NOW)
    ).toBeNull();
  });

  it("rejects a load-in in the past", () => {
    expect(checkSpaceDates({ ...good, loadIn: "2027-03-16T11:00" }, NOW)?.field).toBe("load_in_at");
  });

  it("names the first time that is out of order", () => {
    expect(checkSpaceDates({ ...good, eventStart: "2027-03-17T16:00" }, NOW)?.field).toBe(
      "event_start_at"
    );
    expect(checkSpaceDates({ ...good, eventEnd: "2027-03-17T18:00" }, NOW)?.field).toBe(
      "event_end_at"
    );
    expect(checkSpaceDates({ ...good, loadOut: "2027-03-17T19:00" }, NOW)?.field).toBe(
      "load_out_at"
    );
  });

  it("rejects a missing time", () => {
    expect(checkSpaceDates({ ...good, eventEnd: "" }, NOW)?.field).toBe("event_end_at");
  });
});

describe("plainFieldProblem", () => {
  it("has plain words for known fields and a fallback for the rest", () => {
    expect(plainFieldProblem("requester_email")).toMatch(/email address/);
    expect(plainFieldProblem("something_else")).toBe("Check the form and try again.");
    expect(plainFieldProblem(undefined)).toBe("Check the form and try again.");
  });
});
