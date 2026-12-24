import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { ms } from './reducedMotion';
import { DURATION, EASING } from './tokens';

type Pos = { left: number; top: number };

/**
 * FLIP for lists (§11.3 "List add/remove", turn order, sorting): when `version` changes, rows
 * that moved glide from their old place and new rows fade in. Rows leaving are handled by the
 * component that removes them (fade first, then remove).
 *
 *   const flipRef = useFlip(order.join());
 *   {order.map((id) => <li key={id} ref={flipRef(id)}>…</li>)}
 *
 * Positions use offsetLeft/offsetTop, so scrolling between updates doesn't fake a move.
 * Pass `{ enter: false }` when the rows animate their own entrance (toasts), and `skip` for a
 * row that is placed by hand meanwhile (the one being dragged follows the pointer).
 */
export function useFlip(
  version: unknown,
  { enter = true, skip = null }: { enter?: boolean; skip?: string | null } = {},
) {
  const nodes = useRef(new Map<string, HTMLElement>());
  // Which row to leave alone: read when the list changes (a change of it alone moves nothing).
  const skipRef = useRef(skip);
  useEffect(() => {
    skipRef.current = skip;
  }, [skip]);
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const last = useRef(new Map<string, Pos>());
  /** Positions recorded at least once (nothing animates before that). */
  const mounted = useRef(false);
  const firstRead = useRef<{ frame: number; timer: ReturnType<typeof setTimeout> | null } | null>(
    null,
  );

  const measureAll = useCallback(() => {
    const next = new Map<string, Pos>();
    for (const [key, el] of nodes.current)
      next.set(key, { left: el.offsetLeft, top: el.offsetTop });
    last.current = next;
  }, []);

  useEffect(
    () => () => {
      const f = firstRead.current;
      if (!f) return;
      firstRead.current = null;
      cancelAnimationFrame(f.frame);
      if (f.timer !== null) clearTimeout(f.timer);
    },
    [],
  );

  const flipRef = useCallback((key: string) => {
    let ref = refs.current.get(key);
    if (!ref) {
      ref = (el) => {
        if (el) nodes.current.set(key, el);
        else nodes.current.delete(key);
      };
      refs.current.set(key, ref);
    }
    return ref;
  }, []);

  useLayoutEffect(() => {
    if (!mounted.current) {
      // First render: nothing to animate yet. Record the positions after the browser has
      // painted (free then), instead of forcing a layout in the middle of the mount.
      if (firstRead.current) return;
      const f: { frame: number; timer: ReturnType<typeof setTimeout> | null } = {
        frame: 0,
        timer: null,
      };
      f.frame = requestAnimationFrame(() => {
        f.timer = setTimeout(() => {
          firstRead.current = null;
          measureAll();
          mounted.current = true;
        }, 0);
      });
      firstRead.current = f;
      return;
    }
    const time = ms(DURATION.base);
    const animate = time > 0;
    // Read every position first, then start the animations: reading a position after an
    // animation started forces the browser to lay the page out again, once per row.
    const next = new Map<string, Pos>();
    for (const [key, el] of nodes.current) {
      next.set(key, { left: el.offsetLeft, top: el.offsetTop });
    }
    if (animate) {
      // Only rows on (or near) the screen animate: off-screen ones just take their new place.
      // A long list (a big music library) would otherwise run hundreds of animations at once.
      const margin = window.innerHeight / 2;
      const onScreen = new Set<string>();
      for (const [key, el] of nodes.current) {
        const r = el.getBoundingClientRect();
        if (r.bottom > -margin && r.top < window.innerHeight + margin) onScreen.add(key);
      }
      for (const [key, el] of nodes.current) {
        if (key === skipRef.current || !onScreen.has(key) || typeof el.animate !== 'function')
          continue;
        const pos = next.get(key)!;
        const prev = last.current.get(key);
        if (!prev) {
          if (!enter) continue;
          el.animate(
            [
              { opacity: 0, transform: 'translateY(4px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: time, easing: EASING.out },
          );
          continue;
        }
        const dx = prev.left - pos.left;
        const dy = prev.top - pos.top;
        if (dx || dy) {
          el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
            duration: time,
            easing: EASING.out,
          });
        }
      }
    }
    for (const key of refs.current.keys()) if (!nodes.current.has(key)) refs.current.delete(key);
    last.current = next;
  }, [version, enter, measureAll]);

  return flipRef;
}
