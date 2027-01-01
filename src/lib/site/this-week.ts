import { fromZonedTime } from "date-fns-tz";
import { addDaysYmd, CAL_TZ, partsInTz, ymdKey, ymdToDate } from "../calendar-utils";

export function weekWindow(now: Date) {
  const today = ymdKey(now);
  const midnight = (day: string) => fromZonedTime(day + "T00:00:00", CAL_TZ).toISOString();
  const days = Array.from({ length: 7 }, (_, i) => addDaysYmd(today, i));
  // Sunday is itself the remaining part of this weekend.
  const weekend = Math.max(0, 6 - (partsInTz(now).weekday || 7));
  return {
    start: midnight(today),
    end: midnight(addDaysYmd(today, 7)),
    weekend: days[weekend],
    days: days.map((key, i) => ({
      key,
      label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : undefined,
      date: ymdToDate(key).toLocaleDateString("en-US", {
        timeZone: CAL_TZ, weekday: "long", month: "long", day: "numeric",
      }),
    })),
  };
}
