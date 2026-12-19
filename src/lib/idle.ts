/**
 * Runs `fn` once the browser is idle (or after `timeout` ms at the latest). Returns a cancel
 * function, so it can be an effect's cleanup.
 */
export function whenIdle(fn: () => void, timeout = 2000): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fn, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const t = setTimeout(fn, Math.min(timeout, 1500));
  return () => clearTimeout(t);
}
