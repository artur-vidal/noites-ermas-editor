import { useEffect, useRef, type RefObject } from 'react';

/** A touch that starts this close to the sheet's top edge drags it (the grab handle's band). */
const HANDLE_BAND = 40;
/** Fields keep their own gestures (text selection, sliders). */
const OWN_GESTURE = 'input, textarea, select, [contenteditable="true"], [data-no-drag]';

/**
 * Phones: a bottom sheet follows a finger dragging it down and closes past a third of its
 * height (or on a quick flick); otherwise it springs back. The drag starts on the handle band,
 * or anywhere once the sheet's content is scrolled to the top. Only `translate` changes, written
 * straight to the element (no React render per frame), so the open/close keyframes on
 * `transform` stay untouched.
 */
export function useSheetDrag(
  panel: RefObject<HTMLElement | null>,
  scroller: RefObject<HTMLElement | null>,
  onClose: () => void,
  enabled = true,
) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const el = panel.current;
    if (!enabled || !el) return;
    let startX = 0;
    let startY = 0;
    let startT = 0;
    let lastY = 0;
    let lastT = 0;
    let speed = 0;
    let armed = false; // may become a drag
    let dragging = false;

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length !== 1 || !t) return;
      const target = e.target as Element | null;
      const top = el.getBoundingClientRect().top;
      const onHandle = t.clientY - top < HANDLE_BAND;
      const atTop = (scroller.current?.scrollTop ?? 0) <= 0;
      armed = onHandle || (atTop && !target?.closest(OWN_GESTURE));
      dragging = false;
      startX = t.clientX;
      startY = lastY = t.clientY;
      startT = lastT = e.timeStamp;
      speed = 0;
    };

    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!armed || !t) return;
      const dy = t.clientY - startY;
      if (!dragging) {
        const dx = t.clientX - startX;
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        // Upwards or sideways: an ordinary scroll, not a drag.
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
          armed = false;
          return;
        }
        dragging = true;
        el.style.transition = 'none';
      }
      e.preventDefault();
      const dt = e.timeStamp - lastT;
      if (dt > 0) speed = (t.clientY - lastY) / dt;
      lastY = t.clientY;
      lastT = e.timeStamp;
      el.style.translate = `0 ${Math.max(0, dy)}px`;
    };

    const onEnd = () => {
      if (!dragging) {
        armed = false;
        return;
      }
      armed = dragging = false;
      const dy = lastY - startY;
      const flick = speed > 0.6 && lastT - startT < 600;
      if (dy > el.offsetHeight / 3 || (flick && dy > 24)) {
        // The closing keyframes continue from where the finger left the sheet.
        el.style.transition = '';
        closeRef.current();
        return;
      }
      el.style.transition = 'translate var(--dur-base) var(--ease-out)';
      el.style.translate = '';
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.style.translate = '';
      el.style.transition = '';
    };
  }, [panel, scroller, enabled]);
}
