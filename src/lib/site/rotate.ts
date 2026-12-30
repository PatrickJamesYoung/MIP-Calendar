/**
 * Where a step forward or back lands in a list that wraps at both ends.
 * Used by the Featured Events bar on the homepage.
 */
export function stepIndex(current: number, count: number, step: number): number {
  if (count <= 0) return 0;
  return (((current + step) % count) + count) % count;
}
