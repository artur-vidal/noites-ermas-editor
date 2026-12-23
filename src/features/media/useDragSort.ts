import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { ms } from '../../ui/motion';
import { DURATION, EASING } from '../../ui/motion/tokens';

/** Pointer travel (px) before a press becomes a drag; below it, it stays a click. */
const DRAG_THRESHOLD = 6;

interface Drag {
  id: string;
  order: string[];
  /** Pointer at the start, and the dragged item's slot then (layout px, no transforms). */
  startX: number;
  startY: number;
  slotX: number;
  slotY: number;
}

interface Press {
  id: string;
  pointerId: number;
  x: number;
  y: number;
  target: HTMLElement;
}

export const moveItem = (order: string[], id: string, to: number) => {
  const next = order.filter((x) => x !== id);
  next.splice(to, 0, id);
  return next;
};

/**
 * Reordering by drag and drop (mouse, pen or touch) and by keyboard, with motion that never
 * forces a relayout per frame:
 *   - the dragged item follows the pointer through the CSS `translate` property only;
 *   - the order updates live as it crosses the others, which glide to their new slots (FLIP,
 *     transform only: pass `draggingId` as useFlip's `skip`);
 *   - on drop it settles into its slot, and `onReorder` gets the new order once.
 *
 * `layout` 'list' compares vertical positions (arrow keys ↑/↓ on the handle); 'grid' picks the
 * nearest slot (Alt + ←/→ on the item). Items need `itemRef(id)`; the element that starts a
 * drag spreads `handleProps(id)`. Item positions are read with offsetLeft/offsetTop, so the
 * items' offsetParent must be the list itself (position: relative).
 */
export function useDragSort({
  ids,
  onReorder,
  layout,
}: {
  ids: string[];
  onReorder: (ids: string[]) => void;
  layout: 'list' | 'grid';
}) {
  const [drag, setDragState] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  /** The order just dropped, shown until the new `ids` arrive (no flash of the old order). */
  const [dropped, setDropped] = useState<{ order: string[]; base: string } | null>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const press = useRef<Press | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const frame = useRef(0);
  /** A drag just ended: the click that follows the pointerup must not count as a click. */
  const swallowClick = useRef(false);
  const [listening, setListening] = useState(false);

  const base = ids.join('|');
  const order = drag ? drag.order : dropped && dropped.base === base ? dropped.order : ids;
  const latest = useRef({ order, base, onReorder });
  useLayoutEffect(() => {
    latest.current = { order, base, onReorder };
  });

  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };

  const itemRef = useCallback((id: string) => {
    let ref = refs.current.get(id);
    if (!ref) {
      ref = (el) => {
        if (el) nodes.current.set(id, el);
        else nodes.current.delete(id);
      };
      refs.current.set(id, ref);
    }
    return ref;
  }, []);

  /** Puts the dragged item under the pointer, relative to the slot it has now. */
  const place = (d: Drag) => {
    const el = nodes.current.get(d.id);
    if (!el) return;
    const dx = pointer.current.x - d.startX - (el.offsetLeft - d.slotX);
    const dy = pointer.current.y - d.startY - (el.offsetTop - d.slotY);
    el.style.translate = `${dx}px ${dy}px`;
  };

  // After a live reorder the dragged item has a new slot: keep it under the pointer.
  useLayoutEffect(() => {
    if (drag) place(drag);
  }, [drag]);

  /** Where the dragged item belongs now, from the pointer (layout positions, no transforms). */
  const targetIndex = (d: Drag): number => {
    const el = nodes.current.get(d.id);
    if (!el) return d.order.indexOf(d.id);
    const cx = d.slotX + el.offsetWidth / 2 + (pointer.current.x - d.startX);
    const cy = d.slotY + el.offsetHeight / 2 + (pointer.current.y - d.startY);
    if (layout === 'list') {
      let index = 0;
      for (const id of d.order) {
        if (id === d.id) continue;
        const n = nodes.current.get(id);
        if (n && n.offsetTop + n.offsetHeight / 2 < cy) index++;
      }
      return index;
    }
    let best = d.order.indexOf(d.id);
    let bestDist = Infinity;
    d.order.forEach((id, i) => {
      const n = nodes.current.get(id);
      if (!n) return;
      const x = n.offsetLeft + n.offsetWidth / 2;
      const y = n.offsetTop + n.offsetHeight / 2;
      const dist = (x - cx) ** 2 + (y - cy) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    return best;
  };

  /** The dragged item glides from under the pointer into its slot. */
  const settle = (id: string) => {
    const el = nodes.current.get(id);
    if (!el) return;
    const from = el.style.translate || '0px 0px';
    el.style.translate = '';
    const time = ms(DURATION.fast);
    if (time > 0 && typeof el.animate === 'function' && from !== '0px 0px') {
      el.animate([{ translate: from }, { translate: '0px 0px' }], {
        duration: time,
        easing: EASING.out,
      });
    }
  };

  const finish = (commit: boolean) => {
    cancelAnimationFrame(frame.current);
    const p = press.current;
    press.current = null;
    setListening(false);
    if (p?.target.hasPointerCapture?.(p.pointerId)) p.target.releasePointerCapture(p.pointerId);
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    settle(d.id);
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 0);
    const { base: b, onReorder: done } = latest.current;
    if (commit && d.order.join('|') !== b) {
      setDropped({ order: d.order, base: b });
      done(d.order);
    }
  };

  // Window listeners only while a press is active (no global handlers otherwise).
  const handlers = useRef<{
    move: (e: PointerEvent) => void;
    up: (e: PointerEvent) => void;
    key: (e: globalThis.KeyboardEvent) => void;
  }>({ move: () => {}, up: () => {}, key: () => {} });
  useLayoutEffect(() => {
    handlers.current = {
      move: (e) => {
        const p = press.current;
        if (!p || e.pointerId !== p.pointerId) return;
        pointer.current = { x: e.clientX, y: e.clientY };
        const d = dragRef.current;
        if (!d) {
          if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return;
          const el = nodes.current.get(p.id);
          if (!el) return;
          p.target.setPointerCapture?.(p.pointerId);
          setDrag({
            id: p.id,
            order: latest.current.order,
            startX: p.x,
            startY: p.y,
            slotX: el.offsetLeft,
            slotY: el.offsetTop,
          });
          return;
        }
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
          const cur = dragRef.current;
          if (!cur) return;
          place(cur);
          const to = targetIndex(cur);
          if (to !== cur.order.indexOf(cur.id)) {
            setDrag({ ...cur, order: moveItem(cur.order, cur.id, to) });
          }
        });
      },
      up: (e) => {
        if (press.current && e.pointerId === press.current.pointerId) finish(true);
      },
      key: (e) => {
        if (e.key === 'Escape') finish(false);
      },
    };
  });
  useEffect(() => {
    if (!listening) return;
    const move = (e: PointerEvent) => handlers.current.move(e);
    const up = (e: PointerEvent) => handlers.current.up(e);
    const key = (e: globalThis.KeyboardEvent) => handlers.current.key(e);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', key);
    };
  }, [listening]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const handleProps = (id: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0 || press.current) return;
      press.current = {
        id,
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        target: e.currentTarget,
      };
      pointer.current = { x: e.clientX, y: e.clientY };
      setListening(true);
    },
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (swallowClick.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const back = layout === 'list' ? 'ArrowUp' : 'ArrowLeft';
      const fwd = layout === 'list' ? 'ArrowDown' : 'ArrowRight';
      if (layout === 'grid' && !e.altKey) return; // plain arrows stay free on tiles
      if (e.key !== back && e.key !== fwd) return;
      e.preventDefault();
      const i = order.indexOf(id);
      const to = e.key === back ? i - 1 : i + 1;
      if (to < 0 || to >= order.length) return;
      const next = moveItem(order, id, to);
      setDropped({ order: next, base });
      onReorder(next);
    },
  });

  return { order, draggingId: drag?.id ?? null, itemRef, handleProps };
}
