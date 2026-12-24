import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { Button, Card, Icon, Tip } from '../../ui';
import { cx } from '../../ui/cx';
import type { PlaybackPoint } from './controller';
import { useMedia, useMediaController } from './mediaContext';
import {
  areaItem,
  areasOf,
  fmtPrecise,
  fmtTime,
  parseTime,
  END_ID,
  END_NAME,
  START_ID,
  START_NAME,
} from './mediaFormat';
import { StartButtons } from './mediaUi';
import { heardTime } from './audioEngine';
import { binPeaks, decodeOffline } from './peaks';
import { positionAt } from './timeline';
import { LiveTime } from './Waveform';

/** Waveform resolution kept for the editor: one bin per 2.5 ms. */
const BINS_PER_SECOND = 400;
const MAX_ZOOM = 128;
/** Pointer travel (px) that turns a press on the waveform into a pan. */
const PAN_THRESHOLD = 4;
const TICK_STEPS_S = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];

interface View {
  start: number;
  span: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function fitView(view: View, duration: number): View {
  const span = clamp(view.span, duration / MAX_ZOOM, duration);
  return { span, start: clamp(view.start, 0, Math.max(0, duration - span)) };
}

/** Ruler marks for the visible span: about 8 labels. */
function ticksFor(view: View): { ms: number; label: string }[] {
  const step = (TICK_STEPS_S.find((s) => view.span / 1000 / s <= 9) ?? 600) * 1000;
  const out: { ms: number; label: string }[] = [];
  for (let t = Math.ceil(view.start / step) * step; t <= view.start + view.span; t += step) {
    const label = step < 1000 ? `${fmtTime(t)}.${Math.round((t % 1000) / 100)}` : fmtTime(t);
    out.push({ ms: t, label });
  }
  return out;
}

/** Draws the loudest sample of each pixel column, mirrored around the middle. */
function drawWave(
  canvas: HTMLCanvasElement,
  peaks: Float32Array,
  duration: number,
  from: number,
  to: number,
  color: string,
) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, w, h);
  g.fillStyle = color;
  const bins = peaks.length;
  const perPx = (to - from) / w;
  const mid = h / 2;
  for (let x = 0; x < w; x++) {
    const t0 = from + x * perPx;
    const i0 = Math.floor((t0 / duration) * bins);
    const i1 = Math.max(i0 + 1, Math.ceil(((t0 + perPx) / duration) * bins));
    let v = 0;
    for (let i = Math.max(0, i0); i < Math.min(bins, i1); i++) if (peaks[i]! > v) v = peaks[i]!;
    const bar = Math.max(dpr, v * h * 0.92);
    g.fillRect(x, mid - bar / 2, 1, bar);
  }
}

/**
 * The playback-points editor of one track: zoomable waveform, a private preview (only the GM
 * hears it), points placed at the needle or dragged, and the areas between them.
 */
export function PointsEditor({ assetId, onClose }: { assetId: string; onClose: () => void }) {
  const controller = useMediaController()!;
  const media = useMedia();
  const asset = media.assets.find((a) => a.id === assetId);
  const known = Boolean(asset);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Opened by its address, the library may still be loading.
    if (!known) return;
    let alive = true;
    controller
      .fetchAudio(assetId)
      .then(decodeOffline)
      .then((b) => alive && setBuffer(b))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [controller, assetId, known]);

  const duration = buffer ? buffer.duration * 1000 : (asset?.duration_ms ?? 0);
  const peaks = useMemo(
    () => (buffer ? binPeaks(buffer, Math.ceil(buffer.duration * BINS_PER_SECOND)) : null),
    [buffer],
  );

  if (!asset && !media.assetsLoaded) return <p className="hint">Carregando a música…</p>;
  if (!asset) {
    return (
      <Card title="Pontos de reprodução">
        <p className="hint">Esta música não está mais na biblioteca.</p>
        <Button onClick={onClose}>Voltar ao player</Button>
      </Card>
    );
  }

  return (
    <>
      <NowStrip onClose={onClose} />
      <Card
        aria-label="Pontos de reprodução"
        className="media-channel pe"
        title={asset.title}
        actions={
          <Tip label="Ajuda: como marcar">
            Clique na onda para mover a agulha; arraste a onda para rolar, ou a régua de tempo (no
            topo) para levar a agulha; Ctrl + roda do mouse dá zoom. Ouvir toca só para você (espaço
            também). Marcar ponto (ou M) cria um ponto na agulha; arraste a bandeira para ajustá-lo.
            Os pontos dividem a música em áreas: com um ponto A, Início → A e A → Fim. Arraste as
            bandeiras Início e Fim para pular o silêncio do começo e do fim: nada toca antes do
            Início nem depois do Fim, e os pontos ficam entre os dois.
          </Tip>
        }
      >
        {error ? (
          <p className="form-error">Não deu para abrir a música: {error}</p>
        ) : !peaks || !buffer ? (
          <p className="hint">Carregando a onda…</p>
        ) : (
          <EditorBody
            assetId={asset.id}
            title={asset.title}
            points={asset.points}
            buffer={buffer}
            peaks={peaks}
            duration={duration}
            // Without its own Fim, the track ends where its decoded audio does (the length read
            // from the file's metadata can be a few ms off, and would put the flag off the wave).
            endMs={Math.min(asset.end_ms ?? duration, duration)}
            startMs={asset.start_ms ?? 0}
          />
        )}
      </Card>
    </>
  );
}

/** What the session is playing, with "Começar" when something waits, and the way back. */
function NowStrip({ onClose }: { onClose: () => void }) {
  const controller = useMediaController()!;
  const media = useMedia();
  const row = media.rows.music;
  const asset = row?.asset_id ? media.assets.find((a) => a.id === row.asset_id) : undefined;
  const playing = row?.status === 'playing';
  return (
    <div className="pe-strip">
      <span className="eyebrow pe-strip-label">
        {row?.status === 'preparing' ? 'Carregando em todos' : playing ? 'No ar' : 'Música'}
      </span>
      <span className="pe-strip-title">
        {asset && row && row.status !== 'idle' ? asset.title : 'Nada tocando'}
      </span>
      {row && asset && (playing || row.status === 'paused') && (
        <span className="media-len">
          <LiveTime
            value={() => positionAt(row, controller.clock.now(), asset.duration_ms).positionMs}
            running={playing}
          />{' '}
          / {fmtTime(row.to_ms ?? asset.duration_ms)}
        </span>
      )}
      {row?.status === 'preparing' && <StartButtons channel="music" />}
      <Button variant="ghost" size="sm" icon="chevron-left" onClick={onClose}>
        Voltar ao player
      </Button>
    </div>
  );
}

function EditorBody({
  assetId,
  title,
  points,
  buffer,
  peaks,
  duration,
  endMs,
  startMs,
}: {
  assetId: string;
  title: string;
  points: PlaybackPoint[];
  buffer: AudioBuffer;
  peaks: Float32Array;
  duration: number;
  /** The track's "Fim" (its stored length when unset): nothing plays after it. */
  endMs: number;
  /** The track's "Início": where everything that plays from the start begins. */
  startMs: number;
}) {
  const controller = useMediaController()!;
  const [view, setViewState] = useState<View>({ start: 0, span: duration });
  const viewRef = useRef(view);
  const setView = useCallback(
    (v: View) => {
      const next = fitView(v, duration);
      viewRef.current = next;
      setViewState(next);
    },
    [duration],
  );
  const [head, setHeadState] = useState(0);
  const headRef = useRef(0);
  /**
   * The view pages along with the preview while the needle is in it. Moving the view away
   * from the needle lets the GM look elsewhere; playing from somewhere brings it back.
   */
  const followRef = useRef(true);
  const setFollowing = useCallback((on: boolean) => {
    followRef.current = on;
  }, []);
  /** The GM is dragging the needle along the time ruler: the preview doesn't move it. */
  const scrubbing = useRef(false);
  const [previewing, setPreviewing] = useState(false);
  const [moving, setMoving] = useState<{ id: string; ms: number } | null>(null);
  const [hoverArea, setHoverArea] = useState<string | null>(null);

  const zoomEl = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const needle = useRef<HTMLDivElement>(null);
  const miniNeedle = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const audio = useRef<{
    ctx: AudioContext | null;
    src: AudioBufferSourceNode | null;
    at: number;
    from: number;
  }>({ ctx: null, src: null, at: 0, from: 0 });

  const shown = moving
    ? points.map((p) => (p.id === moving.id ? { ...p, ms: moving.ms } : p))
    : points;
  const sorted = [...shown].sort((a, b) => a.ms - b.ms);
  const start = moving?.id === START_ID ? moving.ms : startMs;
  const end = moving?.id === END_ID ? moving.ms : endMs;
  const areas = areasOf(sorted, end, start);
  /** Points the Início or the Fim went past: the track can't play until they're dealt with. */
  const outside = sorted.filter((p) => p.ms < start - 0.5 || p.ms > end + 0.5);
  const blocked = outside.length > 0;
  /** Points can only be marked between the Início and the Fim. */
  const canMark = (ms: number) => ms >= start && ms <= end;

  // ----- drawing -----

  const paintNeedle = useCallback(
    (ms: number) => {
      const v = viewRef.current;
      const w = zoomEl.current?.clientWidth ?? 0;
      if (needle.current) {
        const x = ((ms - v.start) / v.span) * w;
        needle.current.style.transform = `translateX(${x}px)`;
        needle.current.style.opacity = x < 0 || x > w ? '0' : '1';
      }
      const m = miniNeedle.current;
      if (m)
        m.style.transform = `translateX(${(ms / duration) * (m.parentElement?.clientWidth ?? 0)}px)`;
      if (clock.current) clock.current.textContent = fmtPrecise(ms);
    },
    [duration],
  );

  const redraw = useCallback(() => {
    const color = getComputedStyle(document.documentElement).getPropertyValue('--pencil').trim();
    if (canvas.current) {
      const v = viewRef.current;
      drawWave(canvas.current, peaks, duration, v.start, v.start + v.span, color || '#999');
    }
    paintNeedle(headRef.current);
  }, [peaks, duration, paintNeedle]);

  useEffect(() => {
    redraw();
  }, [view, redraw]);

  useEffect(() => {
    const color = getComputedStyle(document.documentElement).getPropertyValue('--pencil').trim();
    const draw = () => {
      if (mini.current) drawWave(mini.current, peaks, duration, 0, duration, color || '#999');
      redraw();
    };
    draw();
    const ro = new ResizeObserver(draw);
    if (zoomEl.current) ro.observe(zoomEl.current);
    return () => ro.disconnect();
  }, [peaks, duration, redraw]);

  // ----- needle and private preview -----

  const setHead = useCallback(
    (ms: number) => {
      const t = clamp(ms, 0, duration);
      headRef.current = t;
      setHeadState(t);
      paintNeedle(t);
    },
    [duration, paintNeedle],
  );

  const previewPosition = useCallback(() => {
    const a = audio.current;
    if (!a.ctx || !a.src) return headRef.current;
    // Where the sound coming out of the speakers is, not where the audio thread is: a point
    // marked on what the GM hears lands on it.
    return a.from + Math.max(0, heardTime(a.ctx) - a.at) * 1000;
  }, []);

  const stopPreview = useCallback(() => {
    const a = audio.current;
    if (!a.src) return;
    const at = previewPosition();
    const src = a.src;
    a.src = null;
    try {
      src.stop();
    } catch {
      // already ended
    }
    setPreviewing(false);
    setHead(at);
  }, [previewPosition, setHead]);

  /** The GM's own preview from `from`, until `to` when given (an area) or the file's end. */
  const startPreview = useCallback(
    async (from: number, to?: number) => {
      const a = audio.current;
      if (a.src) {
        const old = a.src;
        a.src = null;
        try {
          old.stop();
        } catch {
          // already ended
        }
      }
      a.ctx ??= new AudioContext({ latencyHint: 'interactive' });
      if (a.ctx.state !== 'running') await a.ctx.resume();
      const src = a.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(a.ctx.destination);
      const start = clamp(from, 0, duration - 1);
      if (to !== undefined) src.start(0, start / 1000, Math.max(0, to - start) / 1000);
      else src.start(0, start / 1000);
      a.src = src;
      a.at = a.ctx.currentTime;
      a.from = start;
      src.onended = () => {
        if (audio.current.src !== src) return;
        audio.current.src = null;
        setPreviewing(false);
        setHead(to ?? duration);
      };
      setFollowing(true);
      setPreviewing(true);
    },
    [buffer, duration, setHead, setFollowing],
  );

  // While the GM previews, the session's music and ambience step aside on this device only.
  useEffect(() => {
    controller.engine.setPreviewing(previewing);
    return () => controller.engine.setPreviewing(false);
  }, [controller, previewing]);

  // Needle follows the preview; while following, the view pages along at the right edge.
  useEffect(() => {
    if (!previewing) return;
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (scrubbing.current) return;
      const t = previewPosition();
      headRef.current = t;
      const v = viewRef.current;
      if (followRef.current && (t > v.start + v.span || t < v.start)) {
        setView({ start: t - v.span * 0.05, span: v.span });
      }
      paintNeedle(t);
    };
    loop();
    return () => {
      cancelAnimationFrame(frame);
      setHeadState(headRef.current);
    };
  }, [previewing, previewPosition, paintNeedle, setView]);

  useEffect(
    () => () => {
      const a = audio.current;
      try {
        a.src?.stop();
      } catch {
        // already ended
      }
      void a.ctx?.close();
    },
    [],
  );

  const togglePreview = () => (previewing ? stopPreview() : void startPreview(headRef.current));

  // ----- points -----

  const save = (next: PlaybackPoint[]) => void controller.setPoints(assetId, next);

  const markPoint = () => {
    const ms = Math.round(headRef.current);
    if (!canMark(ms) || points.some((p) => Math.abs(p.ms - ms) < 1)) return;
    save([...points, { id: crypto.randomUUID(), name: `Ponto ${points.length + 1}`, ms }]);
  };

  // ----- zoom and pan -----

  const msAt = (clientX: number) => {
    const el = zoomEl.current!;
    const r = el.getBoundingClientRect();
    const v = viewRef.current;
    return v.start + ((clientX - r.left) / r.width) * v.span;
  };

  /** The GM moves the view: following goes on only while the needle stays in it. */
  const moveView = useCallback(
    (v: View) => {
      setView(v);
      const n = viewRef.current;
      setFollowing(headRef.current >= n.start && headRef.current <= n.start + n.span);
    },
    [setView, setFollowing],
  );

  const zoomTo = (zoom: number, around?: number) => {
    const v = viewRef.current;
    const span = duration / clamp(zoom, 1, MAX_ZOOM);
    const anchor =
      around ??
      (headRef.current >= v.start && headRef.current <= v.start + v.span
        ? headRef.current
        : v.start + v.span / 2);
    const ratio = (anchor - v.start) / v.span;
    moveView({ span, start: anchor - ratio * span });
  };

  // Ctrl/⌘ + wheel zooms around the pointer; Shift + wheel (or a sideways wheel) pans. A plain
  // wheel scrolls the page as usual. Needs a non-passive listener to keep the page still.
  useEffect(() => {
    const el = zoomEl.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const v = viewRef.current;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = Math.exp(e.deltaY * 0.002);
        const anchor = msAt(e.clientX);
        const span = v.span * factor;
        const ratio = (anchor - v.start) / v.span;
        moveView({ span, start: anchor - ratio * span });
      } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        const d = (e.shiftKey ? e.deltaY : e.deltaX) / el.clientWidth;
        moveView({ span: v.span, start: v.start + d * v.span });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [moveView]);

  /** A press on the waveform: a click moves the needle, a drag pans the view. */
  const onWavePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const startX = e.clientX;
    const startView = viewRef.current;
    let panning = false;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!panning && Math.abs(dx) < PAN_THRESHOLD) return;
      panning = true;
      moveView({
        span: startView.span,
        start: startView.start - (dx / el.clientWidth) * startView.span,
      });
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (panning) return;
      const t = msAt(ev.clientX);
      setFollowing(true);
      if (previewing) void startPreview(t);
      else setHead(t);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  /**
   * The time ruler: press or drag to move the needle (the view stays put). While previewing,
   * the sound jumps there on release.
   */
  const onRulerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    e.preventDefault(); // no text selection (it would cancel the drag)
    scrubbing.current = true;
    let t = 0;
    const to = (clientX: number) => {
      t = clamp(msAt(clientX), 0, duration);
      headRef.current = t;
      paintNeedle(t);
    };
    to(e.clientX);
    const move = (ev: PointerEvent) => to(ev.clientX);
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      // A cancelled drag has no position: it stays where it was last.
      if (ev.type === 'pointerup') to(ev.clientX);
      scrubbing.current = false;
      setFollowing(true);
      if (previewing) void startPreview(t);
      else setHead(t);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  /** Minimap: press to centre the view there, drag to slide it. */
  const onMiniPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const centre = (clientX: number) => {
      const r = el.getBoundingClientRect();
      const t = ((clientX - r.left) / r.width) * duration;
      const v = viewRef.current;
      moveView({ span: v.span, start: t - v.span / 2 });
    };
    centre(e.clientX);
    const move = (ev: PointerEvent) => centre(ev.clientX);
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  /**
   * A flag: drag to move the point (or the Início / Fim), click to put the needle on it. Points
   * stay between the Início and the Fim; those two may pass points (the track then can't play
   * until those points are deleted or the mark moved back), never each other.
   */
  const onFlagPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, p: PlaybackPoint) => {
    const isStart = p.id === START_ID;
    const isEnd = p.id === END_ID;
    const [min, max] = isStart ? [0, end - 1] : isEnd ? [start + 1, duration] : [start, end];
    if (e.button !== 0) return;
    e.stopPropagation();
    const startX = e.clientX;
    let dragging = false;
    let last = p.ms;
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.abs(ev.clientX - startX) < PAN_THRESHOLD) return;
      dragging = true;
      // Whole ms, but never past the marks: the track's end isn't a whole ms (rounding it up
      // put the Fim past the wave). Dragged to the very end, the Fim is the track's end.
      const v = clamp(msAt(ev.clientX), min, max);
      last = isEnd && v >= max - 0.5 ? max : clamp(Math.round(v), Math.ceil(min), Math.floor(max));
      setMoving({ id: p.id, ms: last });
    };
    // On the window, not the flag: the flag may leave the view (and the page) while dragged.
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (dragging && isStart) {
        void controller.setStart(assetId, last).finally(() => setMoving(null));
      } else if (dragging && isEnd) {
        void controller
          .setEnd(assetId, last >= duration - 1 ? null : last)
          .finally(() => setMoving(null));
      } else if (dragging) {
        save(points.map((q) => (q.id === p.id ? { ...q, ms: last } : q)));
        setMoving(null);
      } else {
        setHead(p.ms);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return;
    if (e.key === ' ' && t.tagName !== 'BUTTON') {
      e.preventDefault();
      togglePreview();
    } else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      markPoint();
    }
  };

  const zoom = Math.round(duration / view.span);
  const x = (ms: number) => `${((ms - view.start) / view.span) * 100}%`;
  // A hair of slack: a mark right on the track's end must not fall out by rounding.
  const inView = (ms: number) => ms >= view.start - 0.5 && ms <= view.start + view.span + 0.5;
  /** A flag being dragged stays on (clipped by the wave) even when it leaves the view. */
  const shows = (id: string, ms: number) => inView(ms) || moving?.id === id;
  const hovered = areas.find(({ from, to }) => `${from.id}-${to.id}` === hoverArea);

  return (
    <div className="pe-body" onKeyDown={onKeyDown}>
      <div className="pe-toolbar">
        <button
          type="button"
          className={cx('tp', previewing && 'is-on')}
          aria-label={previewing ? 'Parar de ouvir' : 'Ouvir (só você)'}
          title={previewing ? 'Parar de ouvir' : 'Ouvir (só você)'}
          aria-pressed={previewing}
          onClick={togglePreview}
        >
          <Icon name={previewing ? 'pause' : 'play'} size={20} />
        </button>
        <span ref={clock} className="pe-clock" aria-label="Agulha">
          {fmtPrecise(head)}
        </span>
        <span className="pe-spacer" />
        <div className="pe-zoom" role="group" aria-label="Zoom">
          <button
            type="button"
            className="media-ib"
            aria-label="Menos zoom"
            disabled={zoom <= 1}
            onClick={() => zoomTo(zoom / 2)}
          >
            <Icon name="minus" size={16} />
          </button>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={1}
            value={zoom}
            aria-label="Zoom"
            onChange={(e) => zoomTo(Number(e.target.value))}
          />
          <button
            type="button"
            className="media-ib"
            aria-label="Mais zoom"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => zoomTo(zoom * 2)}
          >
            <Icon name="plus" size={16} />
          </button>
          <span className="pe-zoom-val">×{zoom}</span>
          <button
            type="button"
            className="media-ib"
            aria-label="Ver a música inteira"
            title="Ver a música inteira"
            onClick={() => moveView({ start: 0, span: duration })}
          >
            <Icon name="fit" size={16} />
          </button>
        </div>
        <Button
          icon="plus"
          disabled={!canMark(head)}
          title={canMark(head) ? undefined : 'A agulha está fora do trecho entre Início e Fim'}
          onClick={markPoint}
        >
          Marcar ponto
        </Button>
      </div>
      {blocked && (
        <p className="pe-warn" role="alert">
          <Icon name="alert" size={18} />
          <span>
            {outside.length === 1 ? 'O ponto ' : 'Os pontos '}
            <b>{outside.map((p) => p.name).join(', ')}</b>
            {outside.length === 1 ? ' ficou' : ' ficaram'} fora do trecho entre Início e Fim.
            Enquanto isso, esta música não toca: apague{' '}
            {outside.length === 1 ? 'o ponto' : 'os pontos'} ou mova o Início/Fim de volta.
          </span>
        </p>
      )}

      <div
        ref={zoomEl}
        className="pe-wave"
        role="slider"
        tabIndex={0}
        aria-label={`Onda de ${title}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(head)}
        aria-valuetext={fmtPrecise(head)}
        onPointerDown={onWavePointerDown}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 1000 : 100;
          if (e.key === 'ArrowLeft') setHead(headRef.current - step);
          else if (e.key === 'ArrowRight') setHead(headRef.current + step);
          else return;
          e.preventDefault();
        }}
      >
        <div
          className="pe-ruler"
          aria-hidden="true"
          title="Arraste para mover a agulha"
          onPointerDown={onRulerPointerDown}
        >
          {ticksFor(view).map((t) => (
            <span key={t.ms} style={{ left: x(t.ms) }}>
              {t.label}
            </span>
          ))}
        </div>
        {hovered && (
          <div
            className="pe-area"
            aria-hidden="true"
            style={{ left: x(hovered.from.ms), right: `calc(100% - ${x(hovered.to.ms)})` }}
          />
        )}
        <canvas ref={canvas} className="pe-canvas" aria-hidden="true" />
        {start > view.start && (
          <div
            className="pe-before"
            aria-hidden="true"
            style={{ transform: `scaleX(${Math.min(1, (start - view.start) / view.span)})` }}
          />
        )}
        {shows(START_ID, start) && (
          <div
            className={cx('pe-pt is-start', moving?.id === START_ID && 'is-moving')}
            style={{ left: x(start) }}
          >
            <button
              type="button"
              className="pe-flag"
              aria-label={`${START_NAME}, ${fmtPrecise(start)} (arraste para mover)`}
              onPointerDown={(e) =>
                onFlagPointerDown(e, { id: START_ID, name: START_NAME, ms: start })
              }
            >
              {START_NAME}
            </button>
          </div>
        )}
        {end < view.start + view.span && (
          <div
            className="pe-after"
            aria-hidden="true"
            style={{
              transform: `scaleX(${Math.min(1, (view.start + view.span - end) / view.span)})`,
            }}
          />
        )}
        {shows(END_ID, end) && (
          <div
            className={cx('pe-pt is-end', moving?.id === END_ID && 'is-moving')}
            style={{ left: x(end) }}
          >
            <button
              type="button"
              className="pe-flag"
              aria-label={`${END_NAME}, ${fmtPrecise(end)} (arraste para mover)`}
              onPointerDown={(e) => onFlagPointerDown(e, { id: END_ID, name: END_NAME, ms: end })}
            >
              {END_NAME}
            </button>
          </div>
        )}
        {sorted
          .filter((p) => shows(p.id, p.ms))
          .map((p) => (
            <div
              key={p.id}
              className={cx(
                'pe-pt',
                moving?.id === p.id && 'is-moving',
                outside.includes(p) && 'is-out',
              )}
              style={{ left: x(p.ms) }}
            >
              <button
                type="button"
                className="pe-flag"
                aria-label={`Ponto ${p.name}, ${fmtPrecise(p.ms)} (arraste para mover)`}
                onPointerDown={(e) => onFlagPointerDown(e, p)}
              >
                {p.name}
              </button>
            </div>
          ))}
        <div ref={needle} className="pe-needle" aria-hidden="true" />
      </div>

      <div className="pe-mini" onPointerDown={onMiniPointerDown} aria-hidden="true">
        <canvas ref={mini} className="pe-canvas" />
        {start > 0 && (
          <span className="pe-mini-pt is-start" style={{ left: `${(start / duration) * 100}%` }} />
        )}
        {end < duration - 1 && (
          <span className="pe-mini-pt is-start" style={{ left: `${(end / duration) * 100}%` }} />
        )}
        {sorted.map((p) => (
          <span
            key={p.id}
            className={cx('pe-mini-pt', outside.includes(p) && 'is-out')}
            style={{ left: `${(p.ms / duration) * 100}%` }}
          />
        ))}
        <span ref={miniNeedle} className="pe-mini-needle" />
        <span
          className="pe-mini-view"
          style={{
            left: `${(view.start / duration) * 100}%`,
            width: `${(view.span / duration) * 100}%`,
          }}
        />
      </div>
      <div className="np-times">
        <span>0:00</span>
        <span>{fmtTime(duration)}</span>
      </div>

      <div className="pe-lists">
        <section className="pe-points" aria-label="Pontos">
          <h3 className="heading pe-h">Pontos</h3>
          <div className="pe-row is-start">
            <Icon name="flag" size={18} className="pe-row-flag" />
            <span className="pe-name pe-name-fixed">{START_NAME}</span>
            <input
              key={`t-start-${start}`}
              className="pe-time"
              defaultValue={fmtPrecise(start)}
              aria-label="Tempo do Início"
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={(e) => {
                const ms = parseTime(e.currentTarget.value);
                if (ms !== null && ms < end && ms !== start) void controller.setStart(assetId, ms);
                else e.currentTarget.value = fmtPrecise(start);
              }}
            />
            <span className="pe-acts">
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Ouvir ${title} do Início (só você)`}
                onClick={() => void startPreview(start)}
              >
                Ouvir daqui
              </Button>
              <button
                type="button"
                className="media-ib"
                aria-label={`Pôr ${title} na fila (música inteira)`}
                disabled={blocked}
                onClick={() => void controller.enqueue(assetId)}
              >
                <Icon name="queue" size={16} />
              </button>
            </span>
          </div>
          {sorted.length === 0 ? (
            <p className="hint">Nenhum ponto ainda: mova a agulha e use Marcar ponto.</p>
          ) : (
            sorted.map((p) => (
              <div key={p.id} className={cx('pe-row', outside.includes(p) && 'is-out')}>
                {outside.includes(p) ? (
                  <Icon
                    name="alert"
                    size={18}
                    className="pe-row-flag"
                    label="Fora do trecho entre Início e Fim"
                  />
                ) : (
                  <Icon name="flag" size={18} className="pe-row-flag" />
                )}
                <input
                  key={`n-${p.name}`}
                  className="pe-name"
                  defaultValue={p.name}
                  aria-label={`Nome do ponto ${p.name}`}
                  maxLength={40}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    if (name && name !== p.name)
                      save(points.map((q) => (q.id === p.id ? { ...q, name } : q)));
                    else e.currentTarget.value = p.name;
                  }}
                />
                <input
                  key={`t-${p.ms}`}
                  className="pe-time"
                  defaultValue={fmtPrecise(p.ms)}
                  aria-label={`Tempo do ponto ${p.name}`}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  onBlur={(e) => {
                    const ms = parseTime(e.currentTarget.value);
                    if (ms !== null && canMark(ms) && ms !== p.ms)
                      save(points.map((q) => (q.id === p.id ? { ...q, ms } : q)));
                    else e.currentTarget.value = fmtPrecise(p.ms);
                  }}
                />
                <span className="pe-acts">
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Ouvir ${title} a partir de ${p.name} (só você)`}
                    onClick={() => void startPreview(p.ms)}
                  >
                    Ouvir daqui
                  </Button>
                  <button
                    type="button"
                    className="media-ib"
                    aria-label={`Pôr ${title} na fila a partir de ${p.name}`}
                    disabled={blocked}
                    onClick={() => void controller.enqueue(assetId, { from_ms: p.ms, to_ms: null })}
                  >
                    <Icon name="queue" size={16} />
                  </button>
                  <button
                    type="button"
                    className="media-ib"
                    aria-label={`Apagar o ponto ${p.name}`}
                    onClick={() => save(points.filter((q) => q.id !== p.id))}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </span>
              </div>
            ))
          )}
          <div className="pe-row is-start">
            <Icon name="flag" size={18} className="pe-row-flag" />
            <span className="pe-name pe-name-fixed">{END_NAME}</span>
            <input
              key={`t-end-${end}`}
              className="pe-time"
              defaultValue={fmtPrecise(end)}
              aria-label="Tempo do Fim"
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={(e) => {
                const ms = parseTime(e.currentTarget.value);
                if (ms !== null && ms > start && ms !== end) {
                  void controller.setEnd(assetId, ms >= duration - 1 ? null : ms);
                } else e.currentTarget.value = fmtPrecise(end);
              }}
            />
            <span className="pe-acts" />
          </div>
        </section>
        <section className="pe-areas" aria-label="Áreas">
          <h3 className="heading pe-h">Áreas</h3>
          {areas.length === 0 ? (
            <p className="hint">
              Marque um ponto: ele divide a música em áreas (Início → A, A → Fim).
            </p>
          ) : (
            areas.map(({ from, to }) => {
              const key = `${from.id}-${to.id}`;
              const name = `${from.name} → ${to.name}`;
              const item = areaItem({ from, to });
              return (
                <div
                  key={key}
                  className={cx('pe-row pe-arow', hoverArea === key && 'is-on')}
                  onPointerEnter={() => setHoverArea(key)}
                  onPointerLeave={() => setHoverArea(null)}
                  onFocus={() => setHoverArea(key)}
                  onBlur={() => setHoverArea(null)}
                >
                  <button
                    type="button"
                    className="pe-area-name"
                    title="Mostrar a área na onda"
                    onClick={() => {
                      const pad = (to.ms - from.ms) * 0.08;
                      moveView({ start: from.ms - pad, span: to.ms - from.ms + 2 * pad });
                      setHead(from.ms);
                    }}
                  >
                    {name}
                  </button>
                  <span className="media-len">{fmtPrecise(to.ms - from.ms)}</span>
                  <span className="pe-acts">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Ouvir a área ${name} (só você)`}
                      onClick={() => void startPreview(from.ms, to.ms)}
                    >
                      Ouvir área
                    </Button>
                    <button
                      type="button"
                      className="media-ib"
                      aria-label={`Pôr na fila a área ${name}`}
                      disabled={blocked}
                      onClick={() => void controller.enqueue(assetId, item)}
                    >
                      <Icon name="queue" size={16} />
                    </button>
                  </span>
                </div>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
