/** Pure easing math shared by the JS motion helpers (kept apart so it can be unit tested). */

/** Close to --ease-out for number rolls: fast start, soft landing. */
export function easeOutCubic(t: number): number {
  const c = Math.min(Math.max(t, 0), 1);
  return 1 - (1 - c) ** 3;
}

/** The value shown at `elapsed` ms of a roll from `from` to `to`; integers stay integers. */
export function rollValue(from: number, to: number, elapsed: number, duration: number): number {
  if (duration <= 0 || elapsed >= duration) return to;
  const v = from + (to - from) * easeOutCubic(elapsed / duration);
  return Number.isInteger(to) && Number.isInteger(from) ? Math.round(v) : v;
}
