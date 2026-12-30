import { describe, expect, it } from "vitest";
import { checkEventDates, todayInDc, withHttps } from "./checks";

describe("withHttps", () => {
  it("adds https:// when no scheme was typed", () => {
    expect(withHttps("example.org/rsvp")).toBe("https://example.org/rsvp");
    expect(withHttps("  www.example.org ")).toBe("https://www.example.org");
    expect(withHttps("//example.org")).toBe("https://example.org");
  });

  it("leaves full addresses and empty values alone", () => {
    expect(withHttps("https://example.org")).toBe("https://example.org");
    expect(withHttps("http://example.org")).toBe("http://example.org");
    expect(withHttps("HTTPS://Example.org")).toBe("HTTPS://Example.org");
    expect(withHttps("")).toBe("");
    expect(withHttps("   ")).toBe("");
  });
});

describe("todayInDc", () => {
  it("uses Washington's date, not UTC's", () => {
    // 03:00 UTC on the 16th is still the 15th in Washington.
    expect(todayInDc(new Date("2027-03-16T03:00:00Z"))).toBe("2027-03-15");
    expect(todayInDc(new Date("2027-03-16T12:00:00Z"))).toBe("2027-03-16");
  });
});

describe("checkEventDates", () => {
  const today = "2027-03-16";

  it("accepts a start today or later with no end", () => {
    expect(checkEventDates("2027-03-16T18:00", "", false, today)).toBeNull();
    expect(checkEventDates("2027-04-01T09:00", "", false, today)).toBeNull();
  });

  it("rejects a missing or malformed start", () => {
    expect(checkEventDates("", "", false, today)?.field).toBe("starts_at_local");
    expect(checkEventDates("next tuesday", "", false, today)?.field).toBe("starts_at_local");
  });

  it("rejects a start date that has passed", () => {
    const problem = checkEventDates("2027-03-15T18:00", "", false, today);
    expect(problem?.field).toBe("starts_at_local");
    expect(problem?.message).toMatch(/passed/);
  });

  it("rejects an end at or before the start", () => {
    expect(checkEventDates("2027-03-20T18:00", "2027-03-20T17:00", false, today)?.field).toBe(
      "ends_at_local"
    );
    expect(checkEventDates("2027-03-20T18:00", "2027-03-20T18:00", false, today)?.field).toBe(
      "ends_at_local"
    );
    expect(checkEventDates("2027-03-20T18:00", "2027-03-20T20:00", false, today)).toBeNull();
  });

  it("compares dates only for an all-day event", () => {
    expect(checkEventDates("2027-03-20T18:00", "2027-03-20T09:00", true, today)).toBeNull();
    expect(checkEventDates("2027-03-20T18:00", "2027-03-19T09:00", true, today)?.field).toBe(
      "ends_at_local"
    );
  });

  it("rejects a malformed end", () => {
    expect(checkEventDates("2027-03-20T18:00", "later", false, today)?.field).toBe("ends_at_local");
  });
});
