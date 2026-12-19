/**
 * Marks the page idle (`<html data-idle>`) when nobody is using it: the tab is hidden or not
 * focused, or there was no pointer, key, wheel or touch input for IDLE_MS. Endless decorative
 * loops (the brand firefly) pause while idle, so the compositor stops drawing frames during a
 * long session left open; they resume, from where they paused, at the next input.
 *
 * Input only records a timestamp (no React state, no layout); one timer decides when to go idle.
 */
const IDLE_MS = 30_000;
const EVENTS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];

export function trackActivity(root: HTMLElement = document.documentElement): () => void {
  let last = performance.now();
  let idle = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const setIdle = (v: boolean) => {
    if (v === idle) return;
    idle = v;
    if (v) root.dataset.idle = '';
    else delete root.dataset.idle;
  };
  const present = () => !document.hidden && document.hasFocus();

  const check = () => {
    timer = null;
    const quiet = performance.now() - last;
    if (quiet >= IDLE_MS || !present()) {
      setIdle(true);
      return; // the next input wakes it up and re-arms the timer
    }
    timer = setTimeout(check, IDLE_MS - quiet);
  };

  const onInput = () => {
    last = performance.now();
    if (idle && present()) setIdle(false);
    timer ??= setTimeout(check, IDLE_MS);
  };

  const onPresence = () => {
    if (present()) onInput();
    else setIdle(true);
  };

  for (const e of EVENTS) window.addEventListener(e, onInput, { passive: true, capture: true });
  window.addEventListener('focus', onPresence);
  window.addEventListener('blur', onPresence);
  document.addEventListener('visibilitychange', onPresence);
  if (present()) timer = setTimeout(check, IDLE_MS);
  else setIdle(true);

  return () => {
    for (const e of EVENTS) window.removeEventListener(e, onInput, { capture: true });
    window.removeEventListener('focus', onPresence);
    window.removeEventListener('blur', onPresence);
    document.removeEventListener('visibilitychange', onPresence);
    if (timer) clearTimeout(timer);
    delete root.dataset.idle;
  };
}
