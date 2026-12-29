/**
 * Rules for the three Macro tasks behind every gear and space request.
 *
 *   confirm   due 2 days after the request arrives (never after it starts)
 *   prep      due 2 days before pickup / load-in (never before it arrives)
 *   invoice   due the day after return / load-out
 *
 * Dates are calendar days in Eastern time.
 */
export const STEPS = ["confirm", "prep", "invoice"] as const;
export type Step = (typeof STEPS)[number];
export type Kind = "gear" | "spaces";
export type TaskState = "open" | "completed" | "canceled";

export interface ReservationFacts {
  kind: Kind;
  id: string;
  humanId: string;
  who: string;
  status: string;
  createdAt: string;
  startsAt: string;
  endsAt: string;
  invoiceSent: boolean;
}

export interface PlannedTask {
  step: Step;
  title: string;
  markdown: string;
  startDate: string;
  dueDate: string;
  state: TaskState;
}

const ADMIN_BASE = "https://app.movementinfrastructureproject.org/admin";

export function etDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);

function stateFor(step: Step, r: ReservationFacts): TaskState {
  const { status } = r;
  if (step === "invoice" && r.invoiceSent) return "completed";
  if (step === "confirm" && status === "denied") return "completed"; // answered
  if (status === "denied" || status === "cancelled") return "canceled";
  if (step === "confirm" && status !== "tentative") return "completed";
  if (step === "prep" && ["picked_up", "returned", "in_use", "completed"].includes(status)) {
    return "completed";
  }
  return "open";
}

export function planTasks(r: ReservationFacts): PlannedTask[] {
  const received = etDate(r.createdAt);
  const starts = etDate(r.startsAt);
  const ends = etDate(r.endsAt);
  const noun = r.kind === "gear" ? "gear request" : "space request";
  const label = `${noun} ${r.humanId} (${r.who})`;
  const request = `${ADMIN_BASE}/${r.kind}/${encodeURIComponent(r.humanId)}`;
  const invoice = `${ADMIN_BASE}/invoices/${r.kind}/${encodeURIComponent(r.humanId)}`;
  const dates = `${r.kind === "gear" ? "Pickup" : "Load-in"} ${starts}, ${
    r.kind === "gear" ? "return" : "load-out"
  } ${ends} (when this task was created).`;
  const requestLink = `[Open the request in the MIP portal](${request})`;

  const confirmDue = later(received, earlier(addDays(received, 2), starts));
  const prepDue = later(received, addDays(starts, -2));

  return [
    {
      step: "confirm",
      title: `Confirm ${label}`,
      markdown: `${requestLink}\n\n${dates}`,
      startDate: received,
      dueDate: confirmDue,
      state: stateFor("confirm", r),
    },
    {
      step: "prep",
      title: `Prep ${label}`,
      markdown: `${requestLink}\n\n${dates}`,
      startDate: later(received, addDays(prepDue, -1)),
      dueDate: prepDue,
      state: stateFor("prep", r),
    },
    {
      step: "invoice",
      title: `Send invoice for ${label}`,
      markdown: `[Open the invoice in the MIP portal](${invoice})\n\n${requestLink}\n\n${dates}`,
      startDate: ends,
      dueDate: addDays(ends, 1),
      state: stateFor("invoice", r),
    },
  ];
}
