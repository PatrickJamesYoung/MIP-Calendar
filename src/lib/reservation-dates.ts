/**
 * Date checks the Gear and Space request forms run in the browser before
 * sending, so a mix-up is caught where it was typed rather than after a
 * round trip. The server actions keep their own checks and have the last
 * word.
 *
 * All values are browser "datetime-local" strings ("2027-03-16T18:00") read
 * as Washington time. They share one fixed-width format, so comparing them
 * as text is comparing them as time.
 */

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export interface DateProblem {
  /** The form field to send the visitor back to. */
  field: string;
  message: string;
}

/** A moment as a Washington "datetime-local" string. */
export function dcLocalDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/** The earliest moment a request may start, given the notice we ask for. */
export function earliestStart(noticeHours: number, now: Date = new Date()): string {
  return dcLocalDateTime(new Date(now.getTime() + noticeHours * 3_600_000));
}

export function checkGearDates(
  pickupAt: string,
  returnAt: string,
  minNoticeHours: number,
  now: Date = new Date()
): DateProblem | null {
  if (!LOCAL.test(pickupAt)) {
    return { field: "pickup_at", message: "Choose a pickup date and time." };
  }
  if (!LOCAL.test(returnAt)) {
    return { field: "return_at", message: "Choose a return date and time." };
  }
  if (pickupAt.slice(0, 16) < earliestStart(minNoticeHours, now)) {
    return {
      field: "pickup_at",
      message: `Pickup must be at least ${minNoticeHours} hours from now. Choose a later time.`,
    };
  }
  if (returnAt.slice(0, 16) <= pickupAt.slice(0, 16)) {
    return { field: "return_at", message: "The return time must be after the pickup time." };
  }
  return null;
}

export function checkSpaceDates(
  times: { loadIn: string; eventStart: string; eventEnd: string; loadOut: string },
  now: Date = new Date()
): DateProblem | null {
  const fields: Array<[keyof typeof times, string, string]> = [
    ["loadIn", "load_in_at", "load-in"],
    ["eventStart", "event_start_at", "event start"],
    ["eventEnd", "event_end_at", "event end"],
    ["loadOut", "load_out_at", "load-out"],
  ];
  for (const [key, field, name] of fields) {
    if (!LOCAL.test(times[key])) {
      return { field, message: `Choose a date and time for ${name}.` };
    }
  }
  const at = (key: keyof typeof times) => times[key].slice(0, 16);
  if (at("loadIn") < dcLocalDateTime(now)) {
    return { field: "load_in_at", message: "Load-in is in the past. Choose a later time." };
  }
  if (at("eventStart") < at("loadIn")) {
    return { field: "event_start_at", message: "The event start must be at or after load-in." };
  }
  if (at("eventEnd") <= at("eventStart")) {
    return { field: "event_end_at", message: "The event end must be after the event start." };
  }
  if (at("loadOut") < at("eventEnd")) {
    return { field: "load_out_at", message: "Load-out must be at or after the event end." };
  }
  return null;
}

/**
 * Plain words for a field the server's validator turned away. Its own
 * wording ("requester_email: Invalid email address") is not for visitors.
 */
const FIELD_PROBLEMS: Record<string, string> = {
  requester_name: "Enter your name.",
  requester_email: "Enter an email address, like name@example.org.",
  requester_phone: "Keep the phone number under 40 characters.",
  organization: "Keep the organization name under 200 characters.",
  org_tier: "Choose the description that fits your organization.",
  event_title: "Enter a name for your event.",
  event_description: "Tell us about the event, in up to 2,000 characters.",
  pickup_at: "Choose a pickup date and time.",
  return_at: "Choose a return date and time.",
  load_in_at: "Choose a date and time for load-in.",
  event_start_at: "Choose a date and time for the event start.",
  event_end_at: "Choose a date and time for the event end.",
  load_out_at: "Choose a date and time for load-out.",
  acknowledged_tentative: "Tick the box to confirm you understand this is a request.",
  // Also reached when the terms changed while the page sat open, so the
  // ticked box carries an old version.
  acknowledged_policies:
    "Tick the box to agree to the Reservations Terms of Use. If it is already ticked, reload the page and try again.",
  cart: "Your request has no items. Go back and add gear.",
  spaces: "Your request has no rooms. Go back and choose a room.",
};

export function plainFieldProblem(field: string | undefined): string {
  return (field && FIELD_PROBLEMS[field]) || "Check the form and try again.";
}

export const SEND_FAILED =
  "Your request could not be sent. Check your connection and try again.";
export const SAVE_FAILED =
  "Your request could not be saved. Try again in a few minutes, or email Info@MovementInfrastructureProject.org.";
export const CHECK_FAILED =
  "Your request could not be checked just now. Try again in a few minutes.";
export const SPAM_CHECK_FAILED = "The spam check did not finish. Try again.";
