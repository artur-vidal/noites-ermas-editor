import { useEffect, useRef, useState } from 'react';
import { Card } from '../../ui';
import { DURATION, ms } from '../../ui/motion';
import { CLOSE_AFTER_MS, type Handout } from './handouts';
import './handouts.css';

export interface Shown {
  key: string;
  handout: Handout;
  url: string | null;
}

/**
 * The scrim dims the app; the taped handout slides up and settles with a slight tilt.
 * After 3 s a click (or Esc/Enter) sends it away and the scrim fades.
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
    const t = setTimeout(onDone, ms(DURATION.slow));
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
      <div className="handout-sheet">
        <Card tape className={`handout-card ${shown.url ? '' : 'no-image'}`} as="article">
          {shown.url && (
            <div className="handout-image">
              <img src={shown.url} alt="" />
            </div>
          )}
          <div className="handout-text">
            <h2 className="display-l handout-title">{h.titulo}</h2>
            {h.descricao && <p className="lore handout-desc">{h.descricao}</p>}
          </div>
        </Card>
      </div>
      <p className="note handout-hint" aria-live="polite">
        {canClose ? 'Clique para fechar' : ''}
      </p>
    </div>
  );
}
