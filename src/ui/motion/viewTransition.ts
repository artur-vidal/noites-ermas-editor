import { flushSync } from 'react-dom';
import { setTheme, type Theme } from '../theme';
import { ms, prefersReducedMotion } from './reducedMotion';
import { DURATION, EASING } from './tokens';

type TransitionDoc = Document & {
  startViewTransition?: (update: () => void) => { ready: Promise<void>; finished: Promise<void> };
};

/**
 * Runs a DOM-changing update inside a View Transition (route and theme changes, §11.4).
 * React state set inside `update` is flushed synchronously so the browser captures the new
 * state. Browsers without the API just apply the change.
 */
export function withViewTransition(update: () => void): Promise<void> {
  const doc = document as TransitionDoc;
  if (!doc.startViewTransition) {
    update();
    return Promise.resolve();
  }
  return doc.startViewTransition(() => flushSync(update)).finished.catch(() => {});
}

/**
 * Noite ⇄ Dia like turning on a lamp: the new theme grows in a circle from `origin` (usually
 * the switch the user clicked). Reduced motion or no origin: plain cross-fade; no API: instant.
 */
export async function switchTheme(choice: Theme | null, origin?: { x: number; y: number }) {
  const doc = document as TransitionDoc;
  const html = document.documentElement;
  if (!doc.startViewTransition || prefersReducedMotion() || !origin) {
    await withViewTransition(() => setTheme(choice));
    return;
  }
  html.classList.add('vt-lamp');
  const vt = doc.startViewTransition(() => setTheme(choice));
  try {
    await vt.ready;
    const { x, y } = origin;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    html.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      {
        duration: ms(DURATION.slow * 1.5),
        easing: EASING.out,
        pseudoElement: '::view-transition-new(root)',
      },
    );
    await vt.finished;
  } catch {
    // Transition skipped (e.g. another one started): the theme is already applied.
  } finally {
    html.classList.remove('vt-lamp');
  }
}
