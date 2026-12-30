/**
 * Checks the Submit an Event form runs in the browser before sending and the
 * server runs again on arrival. Kept free of server-only imports so both
 * sides (and the tests) can use them.
 */

/**
 * Add "https://" to a web address typed without it ("example.org/rsvp").
 * Anything that already names a scheme, and an empty value, is left alone.
 */
export function withHttps(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/+/, "")}`;
}

/** Today's date in Washington, as YYYY-MM-DD. */
export function todayInDc(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export interface DateProblem {
  field: "starts_at_local" | "ends_at_local";
  message: string;
}

const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/**
 * Check the start and end as typed (browser "datetime-local" values, read as
 * Washington time). Returns the first problem, or null when they are fine.
 */
export function checkEventDates(
  startsAt: string,
  endsAt: string,
  allDay: boolean,
  today: string = todayInDc()
): DateProblem | null {
  if (!LOCAL_DATETIME.test(startsAt)) {
    return { field: "starts_at_local", message: "Choose a start date and time." };
  }
  if (startsAt.slice(0, 10) < today) {
    return {
      field: "starts_at_local",
      message: "The start date has passed. Choose today or a later date.",
    };
  }
  if (!endsAt) return null;
  if (!LOCAL_DATETIME.test(endsAt)) {
    return { field: "ends_at_local", message: "Choose an end date and time, or leave it empty." };
  }
  if (allDay) {
    if (endsAt.slice(0, 10) < startsAt.slice(0, 10)) {
      return { field: "ends_at_local", message: "The end date is before the start date." };
    }
    return null;
  }
  // Same fixed-width format on both sides, so comparing as text is comparing as time.
  if (endsAt.slice(0, 16) <= startsAt.slice(0, 16)) {
    return { field: "ends_at_local", message: "The end must be after the start." };
  }
  return null;
}
