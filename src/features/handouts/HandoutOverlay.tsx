import { useEffect, useRef, useState } from 'react';
import { DURATION, ms } from '../../ui/motion';
import { CLOSE_AFTER_MS, type Handout } from './handouts';
import './handouts.css';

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
    const t = setTimeout(onDone, ms(DURATION.moment));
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
      <div
        className={`handout-stage handout-${h.modo === 'ser' ? 'ser' : 'item'} ${shown.url ? '' : 'no-image'}`}
      >
        {shown.url && (
          <div className="handout-art">
            <img src={shown.url} alt="" />
          </div>
        )}
        <div className="handout-text">
          <h2 className="handout-title">{h.titulo}</h2>
          {h.descricao && <p className="lore handout-desc">{h.descricao}</p>}
        </div>
      </div>
      <p className="note handout-hint" aria-live="polite">
        {canClose ? 'Clique para fechar' : ''}
      </p>
    </div>
  );
}
