import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { ms } from './reducedMotion';
import { DURATION, EASING } from './tokens';

type Pos = { left: number; top: number };

/**
 * FLIP for the direct children of a container, with no keys to wire: when a child leaves or
 * arrives, the children that moved glide from their old place. Children are tracked by
 * element identity, so React keys must be stable.
 *
 * Layout is read synchronously only when the children changed (that is when there is
 * something to animate). Otherwise (the first render, or a re-render with the same children,
 * e.g. a keystroke elsewhere in the sheet) the positions are recorded after the browser has
 * painted, when reading them costs nothing.
 */
export function useFlipChildren(container: RefObject<HTMLElement | null>) {
  const last = useRef(new WeakMap<Element, Pos>());
  const kids = useRef<Element[] | null>(null);
  const later = useRef<{ frame: number; timer: ReturnType<typeof setTimeout> | null } | null>(null);

  useEffect(
    () => () => {
      const l = later.current;
      if (!l) return;
      later.current = null;
      cancelAnimationFrame(l.frame);
      if (l.timer !== null) clearTimeout(l.timer);
    },
    [],
  );

  // Runs after every render on purpose: any render can add or remove children.
  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    const children = [...el.children].filter((c) => c instanceof HTMLElement);
    const before = kids.current;
    kids.current = children;
    const same =
      before !== null &&
      before.length === children.length &&
      before.every((c, i) => c === children[i]);

    if (before === null || same) {
      if (later.current) return; // already scheduled
      const l: { frame: number; timer: ReturnType<typeof setTimeout> | null } = {
        frame: 0,
        timer: null,
      };
      l.frame = requestAnimationFrame(() => {
        l.timer = setTimeout(() => {
          later.current = null;
          const now = container.current;
          if (!now) return;
          const next = new WeakMap<Element, Pos>();
          for (const child of now.children) {
            if (!(child instanceof HTMLElement)) continue;
            next.set(child, { left: child.offsetLeft, top: child.offsetTop });
          }
          last.current = next;
        }, 0);
      });
      later.current = l;
      return;
    }

    const time = ms(DURATION.base);
    const next = new WeakMap<Element, Pos>();
    for (const child of children) {
      if (!(child instanceof HTMLElement)) continue;
      const pos = { left: child.offsetLeft, top: child.offsetTop };
      next.set(child, pos);
      const prev = last.current.get(child);
      if (!prev || time <= 0 || typeof child.animate !== 'function') continue;
      const dx = prev.left - pos.left;
      const dy = prev.top - pos.top;
      if (dx || dy) {
        child.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
          duration: time,
          easing: EASING.out,
        });
      }
    }
    last.current = next;
  });
}
