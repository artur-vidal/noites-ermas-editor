import { useEffect, useRef, useState } from 'react';
import { CLOSE_AFTER_MS, type Handout } from './handouts';
import './handouts.css';

export interface Shown {
  key: string;
  handout: Handout;
  url: string | null;
}

/** Leaving takes this long (keep in sync with handouts.css). */
const EXIT_MS = 650;

/**
 * Dark overlay that blocks the app; the handout slides in from the left to the center.
 * After 3 s a click sends it out to the right and the overlay fades away.
 */
export function HandoutOverlay({ shown, onDone }: { shown: Shown; onDone: () => void }) {
  const [canClose, setCanClose] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const h = shown.handout;

  useEffect(() => {
    ref.current?.focus();
    const t = setTimeout(() => setCanClose(true), CLOSE_AFTER_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onDone, EXIT_MS);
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
      <article className={`handout-card ${shown.url ? '' : 'no-image'}`}>
        {shown.url && (
          <div className="handout-image">
            <img src={shown.url} alt="" />
          </div>
        )}
        <div className="handout-text">
          <h2 className="handout-title">{h.titulo}</h2>
          {h.descricao && <p className="handout-desc">{h.descricao}</p>}
        </div>
      </article>
      <p className="handout-hint" aria-live="polite">
        {canClose ? 'Clique para fechar' : ''}
      </p>
    </div>
  );
}
