import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { cx } from '../../ui/cx';
import { fmtTime } from './mediaFormat';

/** Bars drawn at most (wider bars read better than the stored resolution). */
const SHOWN_BARS = 120;
/** A flat placeholder while a track's waveform isn't known yet. */
const FLAT = Array.from({ length: SHOWN_BARS }, () => 18);

/** The stored waveform grouped into at most SHOWN_BARS bars (loudest of each group). */
function shown(peaks: number[] | null): number[] {
  if (!peaks || peaks.length === 0) return FLAT;
  if (peaks.length <= SHOWN_BARS) return peaks;
  const per = peaks.length / SHOWN_BARS;
  return Array.from({ length: SHOWN_BARS }, (_, i) => {
    let v = 0;
    for (let j = Math.floor(i * per); j < Math.floor((i + 1) * per); j++)
      v = Math.max(v, peaks[j]!);
    return v;
  });
}

function Bars({
  peaks,
  dim,
  className,
}: {
  peaks: number[];
  /** Bars outside [from, to) (0..1 of the track) are dimmed: an area playing. */
  dim?: { from: number; to: number } | null;
  className?: string;
}) {
  return (
    <span className={cx('wave-bars', className)} aria-hidden="true">
      {peaks.map((p, i) => {
        const at = (i + 0.5) / peaks.length;
        const out = dim ? at < dim.from || at >= dim.to : false;
        return (
          <i
            key={i}
            className={out ? 'is-out' : undefined}
            style={{ '--h': Math.max(6, p) / 100 } as CSSProperties}
          />
        );
      })}
    </span>
  );
}

/**
 * The player's waveform: bars fill with green from the left as the track plays. The played
 * layer is revealed by two opposite translations (outer clips, inner counter-moves), so each
 * frame only changes two transforms — no layout, no repaint of the bars.
 */
export function WaveProgress({
  peaks,
  progress,
  running,
  dim,
  label,
}: {
  peaks: number[] | null;
  /** Current progress 0..1, read every frame while running. */
  progress: () => number;
  running: boolean;
  dim?: { from: number; to: number } | null;
  label: string;
}) {
  const outer = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const bars = useMemo(() => shown(peaks), [peaks]);
  const read = useRef(progress);
  useEffect(() => {
    read.current = progress;
  });

  useEffect(() => {
    let frame = 0;
    const paint = () => {
      const r = Math.min(1, Math.max(0, read.current()));
      const hidden = `${(r - 1) * 100}%`;
      if (outer.current) outer.current.style.transform = `translateX(${hidden})`;
      if (inner.current) inner.current.style.transform = `translateX(${(1 - r) * 100}%)`;
    };
    const loop = () => {
      paint();
      frame = requestAnimationFrame(loop);
    };
    if (running && !document.hidden) loop();
    else paint();
    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (running && !document.hidden) loop();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [running]);

  return (
    <div className={cx('wave', !peaks && 'is-flat')} role="img" aria-label={label}>
      <Bars peaks={bars} dim={dim} />
      <span ref={outer} className="wave-played">
        <span ref={inner} className="wave-played-in">
          <Bars peaks={bars} dim={dim} className="is-played" />
        </span>
      </span>
    </div>
  );
}

/** The current time as text, updated by the same frame loop without React renders. */
export function LiveTime({ value, running }: { value: () => number; running: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const read = useRef(value);
  useEffect(() => {
    read.current = value;
  });
  useEffect(() => {
    let frame = 0;
    let last = '';
    const paint = () => {
      const text = fmtTime(read.current());
      if (text !== last && ref.current) ref.current.textContent = last = text;
    };
    const loop = () => {
      paint();
      frame = requestAnimationFrame(loop);
    };
    if (running) loop();
    else paint();
    return () => cancelAnimationFrame(frame);
  }, [running]);
  return <b ref={ref}>{fmtTime(value())}</b>;
}

/** A track's points over its waveform (library rows): flags at each point. */
export function PointsMap({
  peaks,
  durationMs,
  points,
  label,
}: {
  peaks: number[] | null;
  durationMs: number | null;
  points: { id: string; name: string; ms: number }[];
  label: string;
}) {
  const bars = useMemo(() => shown(peaks), [peaks]);
  return (
    <div className="pmap" role="img" aria-label={label}>
      <Bars peaks={bars} />
      {durationMs
        ? points.map((p) => (
            <span
              key={p.id}
              className="pmap-flag"
              style={{ left: `${Math.min(100, (p.ms / durationMs) * 100)}%` }}
            >
              <b>{p.name}</b>
            </span>
          ))
        : null}
    </div>
  );
}

/** Three bars that bounce while a channel plays (on its tab). */
export function Equalizer() {
  return (
    <span className="media-eq" role="img" aria-label="tocando">
      <i />
      <i />
      <i />
    </span>
  );
}
