import { useLayoutEffect, useRef, type RefObject } from 'react';
import { ms } from './reducedMotion';
import { DURATION, EASING } from './tokens';

/**
 * FLIP for the direct children of a container, with no keys to wire: after every render,
 * children that moved (because a sibling left or arrived) glide from their old place.
 * Children are tracked by element identity, so React keys must be stable.
 */
export function useFlipChildren(container: RefObject<HTMLElement | null>) {
  const last = useRef(new WeakMap<Element, { left: number; top: number }>());

  // Runs after every render on purpose: any change in the children can move the others.
  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    const time = ms(DURATION.base);
    const next = new WeakMap<Element, { left: number; top: number }>();
    for (const child of el.children) {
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
