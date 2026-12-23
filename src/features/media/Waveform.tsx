import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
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

/** Seeking on the player's waveform: the track's length and where a jump may land (ms). */
export interface WaveSeek {
  durationMs: number;
  minMs: number;
  maxMs: number;
  /** Called on release (or shortly after the last arrow key): the music jumps for everyone. */
  onSeek: (ms: number) => void;
}

/** Arrow keys move the position this much; Page Up/Down, six times as much. */
const KEY_STEP_MS = 5_000;
/** Arrow keys: the jump is sent once the keys rest this long. */
const KEY_SETTLE_MS = 400;
/** After a jump, the waveform holds the new position this long while the change arrives. */
const HOLD_MS = 1_500;

/**
 * The player's waveform: bars fill with green from the left as the track plays. The played
 * layer is revealed by two opposite translations (outer clips, inner counter-moves), so each
 * frame only changes two transforms — no layout, no repaint of the bars.
 *
 * With `seek`, hovering shows a line with the time above it; pressing moves the line and the
 * green fill there (following the pointer), and only the release makes the music jump. All of
 * it is written straight to the elements: no React render while hovering or dragging.
 */
export function WaveProgress({
  peaks,
  progress,
  running,
  dim,
  label,
  seek,
}: {
  peaks: number[] | null;
  /** Current progress 0..1, read every frame while running. */
  progress: () => number;
  running: boolean;
  dim?: { from: number; to: number } | null;
  label: string;
  seek?: WaveSeek | null;
}) {
  const outer = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const bars = useMemo(() => shown(peaks), [peaks]);
  const read = useRef(progress);
  /** Position shown instead of the real one: while pressing, and until the jump arrives. */
  const held = useRef<{ f: number; until: number } | null>(null);
  const paintRef = useRef(() => {});
  useEffect(() => {
    read.current = progress;
    paintRef.current(); // a paused track still shows changes (a jump, a new item)
  });
  /** Show `f` (0..1) instead of the real position until `until` (null: the real one again). */
  const hold = useCallback((f: number | null, until = Infinity) => {
    held.current = f === null ? null : { f, until };
    paintRef.current();
  }, []);
  const heldAt = useCallback(() => held.current?.f ?? null, []);
  const repaint = useCallback(() => paintRef.current(), []);

  useEffect(() => {
    let frame = 0;
    const paint = () => {
      let r = read.current();
      const h = held.current;
      if (h) {
        // Let go once the real position caught up with the jump (or it never came).
        if (h.until !== Infinity && (Math.abs(r - h.f) < 0.004 || performance.now() > h.until)) {
          held.current = null;
        } else {
          r = h.f;
        }
      }
      r = Math.min(1, Math.max(0, r));
      if (outer.current) outer.current.style.transform = `translateX(${(r - 1) * 100}%)`;
      if (inner.current) inner.current.style.transform = `translateX(${(1 - r) * 100}%)`;
    };
    paintRef.current = paint;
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

  const wave = (
    <div
      className={cx('wave', !peaks && 'is-flat')}
      role={seek ? undefined : 'img'}
      aria-label={seek ? undefined : label}
      aria-hidden={seek ? true : undefined}
    >
      <Bars peaks={bars} dim={dim} />
      <span ref={outer} className="wave-played">
        <span ref={inner} className="wave-played-in">
          <Bars peaks={bars} dim={dim} className="is-played" />
        </span>
      </span>
    </div>
  );
  if (!seek) return wave;
  return (
    <SeekArea
      hold={hold}
      heldAt={heldAt}
      repaint={repaint}
      progress={progress}
      seek={seek}
      label={label}
    >
      {wave}
    </SeekArea>
  );
}

/** The seek surface around the waveform: the hover line, its time, pointer and keys. */
function SeekArea({
  hold,
  heldAt,
  repaint,
  progress,
  seek,
  label,
  children,
}: {
  hold: (f: number | null, until?: number) => void;
  heldAt: () => number | null;
  repaint: () => void;
  progress: () => number;
  seek: WaveSeek;
  label: string;
  children: ReactNode;
}) {
  const area = useRef<HTMLDivElement>(null);
  const seekRef = useRef(seek);
  const progressRef = useRef(progress);
  useEffect(() => {
    seekRef.current = seek;
    progressRef.current = progress;
  });
  const line = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const box = useRef<{ left: number; width: number; tip: number } | null>(null);
  const press = useRef<number | null>(null);
  const keyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (keyTimer.current) clearTimeout(keyTimer.current);
    },
    [],
  );

  const measure = () => {
    const r = area.current!.getBoundingClientRect();
    box.current = { left: r.left, width: r.width, tip: tip.current?.offsetWidth ?? 0 };
    return box.current;
  };
  /** A media position (ms), kept where a jump may land. */
  const clampMs = (ms: number) => {
    const s = seekRef.current;
    return Math.min(s.maxMs, Math.max(s.minMs, ms));
  };
  const msAt = (clientX: number) => {
    const b = box.current ?? measure();
    const x = Math.min(1, Math.max(0, (clientX - b.left) / Math.max(1, b.width)));
    return clampMs(x * seekRef.current.durationMs);
  };
  /** The line and its time at a media position. */
  const showAt = (ms: number) => {
    const b = box.current ?? measure();
    const s = seekRef.current;
    const x = (ms / Math.max(1, s.durationMs)) * b.width;
    if (line.current) line.current.style.transform = `translateX(${x}px)`;
    const t = tip.current;
    if (t) {
      const text = fmtTime(ms);
      if (t.textContent !== text) t.textContent = text;
      // Centered on the line, but never past the waveform's edges.
      const half = b.tip / 2;
      const tx = Math.min(b.width - half, Math.max(half, x)) - half;
      t.style.transform = `translateX(${tx}px)`;
    }
  };
  const setClass = (name: string, on: boolean) => area.current?.classList.toggle(name, on);

  /** The jump is sent; the waveform holds the new place until the change arrives. */
  const commit = (ms: number) => {
    const s = seekRef.current;
    hold(ms / s.durationMs, performance.now() + HOLD_MS);
    s.onSeek(ms);
    setTimeout(repaint, HOLD_MS + 50);
  };
  const holdMs = (ms: number) => hold(ms / seekRef.current.durationMs);

  const onPointerEnter = (e: ReactPointerEvent) => {
    measure();
    if (e.pointerType === 'mouse') {
      showAt(msAt(e.clientX));
      box.current = measure(); // the time text was set: measure its width again
      setClass('is-hover', true);
    }
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    if (press.current === null && e.pointerType !== 'mouse') return;
    const ms = msAt(e.clientX);
    showAt(ms);
    if (press.current === e.pointerId) holdMs(ms);
  };
  const onPointerLeave = (e: ReactPointerEvent) => {
    if (press.current === null && e.pointerType === 'mouse') setClass('is-hover', false);
  };
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 || press.current !== null) return;
    area.current?.setPointerCapture(e.pointerId);
    press.current = e.pointerId;
    measure();
    const ms = msAt(e.clientX);
    showAt(ms);
    box.current = measure();
    showAt(ms);
    setClass('is-hover', true);
    setClass('is-scrub', true);
    holdMs(ms);
  };
  const end = (e: ReactPointerEvent, send: boolean) => {
    if (press.current !== e.pointerId) return;
    press.current = null;
    setClass('is-scrub', false);
    if (e.pointerType !== 'mouse') setClass('is-hover', false);
    if (send) {
      commit(msAt(e.clientX));
    } else {
      hold(null);
    }
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape' && press.current !== null) {
      press.current = null;
      setClass('is-scrub', false);
      hold(null);
      return;
    }
    const s = seekRef.current;
    const now = (heldAt() ?? progressRef.current()) * s.durationMs;
    const steps: Record<string, number> = {
      ArrowLeft: -KEY_STEP_MS,
      ArrowDown: -KEY_STEP_MS,
      ArrowRight: KEY_STEP_MS,
      ArrowUp: KEY_STEP_MS,
      PageDown: -6 * KEY_STEP_MS,
      PageUp: 6 * KEY_STEP_MS,
    };
    let ms: number;
    if (e.key in steps) ms = clampMs(now + steps[e.key]!);
    else if (e.key === 'Home') ms = s.minMs;
    else if (e.key === 'End') ms = s.maxMs;
    else return;
    e.preventDefault();
    measure();
    showAt(ms);
    box.current = measure();
    showAt(ms);
    setClass('is-hover', true);
    holdMs(ms);
    if (keyTimer.current) clearTimeout(keyTimer.current);
    keyTimer.current = setTimeout(() => commit(ms), KEY_SETTLE_MS);
  };

  const pos = Math.min(seek.maxMs, Math.max(seek.minMs, progress() * seek.durationMs));
  return (
    <div
      ref={area}
      className="wave-seek"
      role="slider"
      tabIndex={0}
      aria-label={`Posição: ${label}`}
      aria-valuemin={Math.round(seek.minMs / 1000)}
      aria-valuemax={Math.round(seek.maxMs / 1000)}
      aria-valuenow={Math.round(pos / 1000)}
      aria-valuetext={`${fmtTime(pos)} de ${fmtTime(seek.durationMs)}`}
      onPointerEnter={onPointerEnter}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onPointerDown={onPointerDown}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
      onKeyDown={onKeyDown}
      onBlur={() => setClass('is-hover', false)}
    >
      {children}
      <span ref={line} className="wave-cursor" aria-hidden="true" />
      <span ref={tip} className="wave-tip" aria-hidden="true">
        0:00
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
