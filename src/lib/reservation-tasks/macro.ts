import { Macro } from "@macro-inc/sdk";
import type { PlannedTask } from "./plan";

/** The few Macro calls the sync needs, so tests can stand in for Macro. */
export interface TaskGateway {
  findByTitle(title: string): Promise<string | null>;
  create(task: PlannedTask): Promise<string>;
  setDates(id: string, startDate: string, dueDate: string): Promise<void>;
  isCompleted(id: string): Promise<boolean>;
  setState(id: string, state: "completed" | "canceled" | "not_started"): Promise<void>;
}

// Macro's built-in date properties, the same ids for every account.
const DUE_DATE = "00000001-0000-0000-0000-000000000004";
const START_DATE = "00000001-0000-0000-0000-000000000015";
const REQUEST_TIMEOUT_MS = 10_000;

export const macroTaskUrl = (id: string) => `https://macro.com/app/task/${id}`;

/** Null when MACRO_API_KEY isn't set. The key acts as the person who made it. */
export function macroGateway(): TaskGateway | null {
  const token = process.env.MACRO_API_KEY?.trim();
  if (!token) return null;
  const macro = new Macro({
    token,
    fetch: (input, init) =>
      fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
  });
  return {
    async findByTitle(title) {
      const hits = [];
      for await (const task of macro.tasks.search(title, { maxItems: 10 })) hits.push(task);
      if (hits.length === 0) return null;
      const match = (await macro.tasks.summaries(hits)).find((s) => s.name === title);
      return match?.task.id ?? null;
    },
    async create(task) {
      const created = await macro.tasks.create({
        name: task.title,
        markdown: task.markdown,
        startDate: task.startDate,
        dueDate: task.dueDate,
        shareWithTeam: false,
      });
      return created.id;
    },
    async setDates(id, startDate, dueDate) {
      const task = macro.tasks.byId(id);
      // Due first: Macro caps a start date at the current due date.
      await task.setProperty(macro.properties.definition(DUE_DATE), {
        type: "date",
        value: `${dueDate}T00:00:00Z`,
      });
      await task.setProperty(macro.properties.definition(START_DATE), {
        type: "date",
        value: `${startDate}T00:00:00Z`,
      });
    },
    async isCompleted(id) {
      return (await macro.tasks.byId(id).completed()) === true;
    },
    async setState(id, state) {
      await macro.tasks.byId(id).setStatus(state);
    },
  };
}
