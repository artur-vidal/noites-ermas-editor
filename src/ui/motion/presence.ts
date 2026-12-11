import { useEffect, useState } from 'react';
import { ms } from './reducedMotion';

/**
 * Plays a leave animation on `el`, then calls `done` (removing a stamp, a toast, a row).
 * Without the Web Animations API (tests) or under reduced motion it calls `done` at once.
 */
export function animateOut(
  el: Element | null,
  keyframes: Keyframe[],
  duration: number,
  done: () => void,
  easing = 'cubic-bezier(0.4, 0, 1, 1)',
) {
  const time = ms(duration);
  if (!el || typeof el.animate !== 'function' || time <= 0) {
    done();
    return;
  }
  el.animate(keyframes, { duration: time, easing, fill: 'forwards' }).finished.then(done, done);
}

export type PresenceState = 'open' | 'closing' | 'closed';

/**
 * Keeps something mounted while it plays its closing animation (dialogs, drawers, banners).
 * `state` is 'open', then 'closing' for `exitDuration` ms after `open` turns false, then
 * 'closed'. Put it in a data-state attribute and let the CSS animate.
 */
export function usePresence(open: boolean, exitDuration: number): PresenceState {
  const [state, setState] = useState<PresenceState>(open ? 'open' : 'closed');
  const [prevOpen, setPrevOpen] = useState(open);

  // Derive the next state during render (React's recommended pattern for state from props).
  if (open !== prevOpen) {
    setPrevOpen(open);
    setState(open ? 'open' : ms(exitDuration) > 0 ? 'closing' : 'closed');
  }

  useEffect(() => {
    if (state !== 'closing') return;
    const t = setTimeout(() => setState('closed'), ms(exitDuration));
    return () => clearTimeout(t);
  }, [state, exitDuration]);

  return state;
}
