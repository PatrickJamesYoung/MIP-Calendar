/**
 * Where the Tab key should send focus while a details window is open, so
 * that focus stays inside the window instead of moving to the page behind.
 *
 * `count` is how many focusable controls the window holds and `index` is
 * the position of the one that has focus now (-1 when focus is on the
 * window itself or anywhere outside it). Returns the position to move to,
 * or null to let the browser move focus as it normally would.
 */
export function trapTarget(
  count: number,
  index: number,
  shift: boolean,
): number | null {
  if (count <= 0) return null;
  if (index < 0) return shift ? count - 1 : 0;
  if (shift && index === 0) return count - 1;
  if (!shift && index === count - 1) return 0;
  return null;
}

/** Controls a visitor can reach with the Tab key. */
export const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");
