import { completeReservationTask } from "@/app/admin/(shell)/reservation-tasks/actions";
import { TaskDoneButton } from "@/components/admin/task-done-button";
import { macroTaskUrl } from "@/lib/reservation-tasks/macro";
import { STEPS, type Kind, type Step } from "@/lib/reservation-tasks/plan";
import { loadTaskRows, type TaskRow } from "@/lib/reservation-tasks/sync";

const LABEL: Record<Step, string> = {
  confirm: "Confirm request",
  prep: "Prep",
  invoice: "Send invoice",
};
const day = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  });

/** Follow-through steps for one request, mirrored to Macro tasks. */
export async function ReservationTasksPanel({ kind, reservationId, humanId, only }: {
  kind: Kind;
  reservationId: string;
  humanId: string;
  only?: Step;
}) {
  let rows: TaskRow[] = [];
  let loadError = false;
  try {
    rows = await loadTaskRows(kind, reservationId);
  } catch (e) {
    console.error("[reservation-tasks] panel", (e as Error).message);
    loadError = true;
  }
  const steps = STEPS.filter((s) => !only || s === only);
  const shown = steps.flatMap((s) => rows.filter((r) => r.step === s));
  if (!loadError && shown.length === 0) return null;

  return (
    <section className="rounded-lg border bg-white p-5 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-500">Tasks</h2>
      {loadError && <p role="alert" className="text-sm text-red-700">Tasks couldn&apos;t be loaded. Refresh to try again.</p>}
      <ul className="space-y-4">
        {shown.map((row) => {
          const done = Boolean(row.completed_at);
          const canceled = !done && row.synced_state === "canceled";
          return (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 text-sm">
                <div className="font-medium">{LABEL[row.step]}</div>
                <div className="text-neutral-600">
                  {done ? "Done" : canceled ? "Cancelled" : `Due ${day(row.due_date)}`}
                  {row.macro_task_id && (
                    <>
                      {" · "}
                      <a href={macroTaskUrl(row.macro_task_id)} target="_blank" rel="noreferrer" className="text-sky-700 underline">
                        Open in Macro
                      </a>
                    </>
                  )}
                </div>
                {row.last_error && (
                  <p className="mt-1 text-amber-800" title={row.last_error}>
                    Macro isn&apos;t up to date. It will retry automatically.
                  </p>
                )}
              </div>
              {!done && !canceled && (
                <form action={completeReservationTask}>
                  <input type="hidden" name="kind" value={kind} />
                  <input type="hidden" name="reservation_id" value={reservationId} />
                  <input type="hidden" name="human_id" value={humanId} />
                  <input type="hidden" name="step" value={row.step} />
                  <TaskDoneButton label={row.step === "invoice" ? "Mark sent" : "Mark done"} task={LABEL[row.step]} />
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
