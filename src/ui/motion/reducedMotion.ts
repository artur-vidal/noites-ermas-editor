import { useSyncExternalStore } from 'react';
import { DURATION } from './tokens';

const QUERY = '(prefers-reduced-motion: reduce)';
const CHANGE = 'vg-motion-change';
let scale = 1;

/**
 * True when motion should be reduced: the OS setting, or the /dev/ui motion lab toggle
 * (data-motion="reduce" on <html>) (docs/REDESIGN.md §11.5).
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.dataset.motion === 'reduce') return true;
  return !!window.matchMedia?.(QUERY).matches;
}

/** A token duration in ms, after slow motion and reduced motion (0 when reduced). */
export function ms(duration: number): number {
  return prefersReducedMotion() ? 0 : duration * scale;
}

function subscribe(onChange: () => void) {
  const mq = window.matchMedia?.(QUERY);
  mq?.addEventListener('change', onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    mq?.removeEventListener('change', onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

/** Reactive version of prefersReducedMotion(). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}

/** Motion lab: force reduced motion on or off, regardless of the OS. */
export function setForcedReducedMotion(on: boolean) {
  if (on) document.documentElement.dataset.motion = 'reduce';
  else delete document.documentElement.dataset.motion;
  window.dispatchEvent(new Event(CHANGE));
}

/** Motion lab: slow every animation down (CSS tokens and JS helpers). 1 = normal speed. */
export function setMotionScale(factor: number) {
  scale = factor;
  const style = document.documentElement.style;
  for (const [key, value] of Object.entries(DURATION)) {
    const name = key === 'stagger' ? '--stagger' : `--dur-${key}`;
    if (factor === 1) style.removeProperty(name);
    else style.setProperty(name, `${value * factor}ms`);
  }
  window.dispatchEvent(new Event(CHANGE));
}

export function motionScale(): number {
  return scale;
}
