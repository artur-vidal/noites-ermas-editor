import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** Runs `fn` after the browser has painted the current frame. */
export function afterPaint(fn: () => void): void {
  requestAnimationFrame(() => setTimeout(fn, 0));
}

/** If the stored value never matches (rejected, normalized), show it anyway after this. */
const SETTLE_MS = 2000;

/**
 * Optimistic control state (checkboxes, sliders). A change shows on the next frame — only this
 * component re-renders — and `commit`, which may update a big store or the server, runs after
 * that paint, at most once per frame (a dragged slider sends its latest value only).
 * The local value stays until the stored value reaches it, so the control never flickers back.
 */
export function useLocalFirst<T>(value: T, commit: (v: T) => void): [T, (v: T) => void] {
  const [local, setLocal] = useState<{ v: T; id: number } | null>(null);
  const commitRef = useRef(commit);
  const latest = useRef<{ v: T } | null>(null);
  const seq = useRef(0);
  useLayoutEffect(() => {
    commitRef.current = commit;
  });

  // Our change landed: back to showing the stored value.
  if (local && Object.is(local.v, value)) setLocal(null);

  const change = useCallback((v: T) => {
    const id = ++seq.current;
    setLocal({ v, id });
    if (!latest.current) {
      afterPaint(() => {
        const pending = latest.current;
        latest.current = null;
        if (pending) commitRef.current(pending.v);
      });
    }
    latest.current = { v };
    setTimeout(() => setLocal((l) => (l?.id === id ? null : l)), SETTLE_MS);
  }, []);

  return [local ? local.v : value, change];
}
