import { useEffect, useRef, useState, type RefObject } from 'react';
import { DURATION, ms } from '../../ui/motion';
import { CLOSE_AFTER_MS, type Handout } from './handouts';
import './handouts.css';

/** The scrim finishes fading this long after the handout has left (see handouts.css). */
const SCRIM_LINGER_MS = 500;

export interface Shown {
  key: string;
  handout: Handout;
  url: string | null;
}

/**
 * The scrim darkens the app and the handout slides in from the left to the centre. After 3 s
 * a click (or Esc/Enter) sends it out to the right and the scrim fades.
 * "item": the image tilted like a paper, the white title and description beside it.
 * "ser": the image on top, the title and description below.
 * "estatico": only the image, centred; the title is just the GM's label (and the dialog's name).
 */
export function HandoutOverlay({ shown, onDone }: { shown: Shown; onDone: () => void }) {
  const [canClose, setCanClose] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const h = shown.handout;
  const isItem = h.modo === 'item';
  const still = h.modo === 'estatico';
  usePointerTilt(ref, art, isItem && !!shown.url);

  useEffect(() => {
    ref.current?.focus();
    const t = setTimeout(() => setCanClose(true), CLOSE_AFTER_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onDone, ms(DURATION.moment + SCRIM_LINGER_MS));
    return () => clearTimeout(t);
  }, [leaving, onDone]);

  const close = () => {
    if (canClose && !leaving) setLeaving(true);
  };

  return (
    <div
      ref={ref}
      className={`handout-overlay ${leaving ? 'is-leaving' : ''} ${canClose ? 'can-close' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Handout: ${h.titulo}`}
      tabIndex={-1}
      onClick={close}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          close();
        }
      }}
    >
      <div className="handout-scrim" aria-hidden="true" />
      <div className={`handout-stage handout-${h.modo} ${shown.url ? '' : 'no-image'}`}>
        {shown.url && (
          <div ref={art} className="handout-art">
            <img src={shown.url} alt="" />
          </div>
        )}
        {!still && (
          <div className="handout-text">
            <h2 className="handout-title">{h.titulo}</h2>
            {h.descricao && <p className="lore handout-desc">{h.descricao}</p>}
          </div>
        )}
      </div>
      <p className="note handout-hint" aria-live="polite">
        {canClose ? 'Clique para fechar' : ''}
      </p>
    </div>
  );
}

/**
 * Items lean a little towards the mouse. The pointer's offset from the centre (-1…1 on each
 * axis) goes to CSS variables on the art, so moving the mouse never re-renders. Only for a
 * real hovering pointer; reduced motion zeroes the effect in CSS.
 */
function usePointerTilt(
  area: RefObject<HTMLElement | null>,
  target: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const el = area.current;
    if (!enabled || !el || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const t = target.current;
        if (!t) return;
        const x = (e.clientX / window.innerWidth) * 2 - 1;
        const y = (e.clientY / window.innerHeight) * 2 - 1;
        t.style.setProperty('--tilt-x', x.toFixed(3));
        t.style.setProperty('--tilt-y', y.toFixed(3));
      });
    };
    el.addEventListener('pointermove', onMove);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', onMove);
    };
  }, [area, target, enabled]);
}
