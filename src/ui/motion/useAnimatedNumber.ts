import { useEffect, useRef, useState } from 'react';
import { rollValue } from './easing';
import { ms } from './reducedMotion';
import { DURATION } from './tokens';

/**
 * Rolls a displayed number to its new value (PV, Energia, totals, meters; §11.3 "Numbers").
 * The first render shows the value as is; later changes count up or down. A new change while
 * rolling continues from the number on screen. Reduced motion: jumps straight to the value.
 */
export function useAnimatedNumber(value: number, duration: number = DURATION.base): number {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    const start = performance.now();
    const time = ms(duration);
    let frame = requestAnimationFrame(function step(now) {
      const elapsed = time <= 0 ? time : now - start;
      const v = rollValue(from, value, elapsed, time);
      shownRef.current = v;
      setShown(v);
      if (elapsed < time) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return shown;
}
