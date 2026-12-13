import { useState, type CSSProperties } from 'react';
import { cx } from '../cx';
import { useAnimatedNumber } from '../motion';
import { Note } from '../Note/Note';
import './Meter.css';

export type MeterTone = 'blood' | 'tide' | 'glow' | 'ember';

/**
 * A ruler that fills with light (or blood). One tick per point (per 5 past 50); cells when the
 * max is 12 or less. A glow meter past half shimmers. With `marks`, the Portas da Morte show
 * at 0.
 *
 * Motion: the number rolls; damage leaves the lost part as a trail that drains a moment later;
 * healing grows the fill with a short glow.
 */
export function Meter({
  label,
  value,
  max,
  tone = 'blood',
  marks,
  lostMarks,
  onMarker,
  compact = false,
  className,
}: {
  label: string;
  value: number;
  max: number;
  tone?: MeterTone;
  /** Portas da Morte left (0–3). Shown when the value is 0 or less. */
  marks?: number;
  /**
   * Which of the three markers are lost (struck). With `onMarker`, each marker is a button
   * that toggles its own state.
   */
  lostMarks?: readonly boolean[];
  onMarker?: (index: number) => void;
  compact?: boolean;
  className?: string;
}) {
  const top = Math.max(1, max);
  const pct = Math.max(0, Math.min(1, value / top));
  const shown = useAnimatedNumber(value);
  const down = value <= 0 && marks != null;

  // Direction of the last change, derived during render; `pulse` restarts the heal glow.
  const [last, setLast] = useState({ value, dir: 'none' as 'up' | 'down' | 'none', pulse: 0 });
  if (last.value !== value) {
    const dir = value > last.value ? 'up' : 'down';
    setLast({ value, dir, pulse: last.pulse + (dir === 'up' ? 1 : 0) });
  }

  return (
    <div
      className={cx(
        'vg-meter',
        `vg-meter-${tone}`,
        down && 'is-down',
        compact && 'is-compact',
        top <= 12 && 'is-few',
        tone === 'glow' && pct > 0.5 && 'is-strong',
        className,
      )}
      data-dir={last.dir}
      style={{ '--max': top, '--tick': top > 50 ? 5 : 1, '--pct': pct } as CSSProperties}
    >
      <div className="vg-meter-head">
        <span className="vg-meter-label">{label}</span>
        <span className="vg-meter-value">
          <strong>{shown}</strong>
          <span>/{top}</span>
        </span>
      </div>
      <div
        className="vg-meter-ruler"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={top}
        aria-valuenow={value}
      >
        <div className="vg-meter-trail" />
        <div className="vg-meter-fill" />
        {last.pulse > 0 && last.dir === 'up' && (
          <div key={last.pulse} className="vg-meter-pulse" aria-hidden="true" />
        )}
      </div>
      {down && (
        <div className="vg-meter-doors">
          <Note tone="blood">portas da morte</Note>
          {onMarker ? (
            <span className="vg-doors" role="group" aria-label={`Marcadores: ${marks} de 3`}>
              {[0, 1, 2].map((i) => {
                const lost = lostMarks?.[i] ?? i >= marks;
                return (
                  <button
                    key={i}
                    type="button"
                    className={cx('vg-door', 'is-button', lost ? 'is-lost' : 'is-left')}
                    aria-pressed={lost}
                    aria-label={`Marcador ${i + 1}: ${lost ? 'perdido' : 'intacto'}`}
                    title={lost ? 'Perdido. Clique para desfazer.' : 'Intacto. Clique para riscar.'}
                    onClick={() => onMarker(i)}
                  />
                );
              })}
            </span>
          ) : (
            <span className="vg-doors" role="img" aria-label={`${marks} de 3 restantes`}>
              {[0, 1, 2].map((i) => (
                <span key={i} className={cx('vg-door', i < marks ? 'is-left' : 'is-lost')} />
              ))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
