import type { MediaAsset, PlaybackPoint } from './controller';
import type { PlaybackRow } from './timeline';

export const STATUS: Record<PlaybackRow['status'], string> = {
  idle: 'Parado',
  preparing: 'Carregando em todos…',
  playing: 'Tocando',
  paused: 'Pausado',
};

export const fmtTime = (ms: number | null | undefined) => {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** m:ss.mmm, for the playback-points editor. */
export const fmtPrecise = (ms: number) => {
  const t = Math.max(0, Math.round(ms));
  const m = Math.floor(t / 60_000);
  const s = Math.floor((t % 60_000) / 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(t % 1000).padStart(3, '0')}`;
};

/** Parses "m:ss.mmm", "m:ss" or plain seconds; null when it isn't a time. */
export function parseTime(text: string): number | null {
  const t = text.trim().replace(',', '.');
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(t);
  if (!m) return null;
  const minutes = m[1] ? Number(m[1]) : 0;
  const seconds = Number(m[2]);
  if (!Number.isFinite(seconds) || (m[1] && seconds >= 60)) return null;
  return Math.round((minutes * 60 + seconds) * 1000);
}

/** How the current or queued item reads: whole track, from a point, or an area. */
export function describeItem(
  asset: MediaAsset | undefined,
  from: number | null,
  to: number | null,
): string {
  const end = asset?.duration_ms ?? null;
  const name = (ms: number) =>
    asset?.points.find((p) => Math.abs(p.ms - ms) < 1)?.name ??
    (ms < 1 ? START_NAME : end !== null && Math.abs(ms - end) < 1 ? END_NAME : fmtTime(ms));
  if (to !== null) return `área ${name(from ?? 0)} → ${name(to)}`;
  if (from !== null && from > 0) return `a partir de ${name(from)}`;
  return 'música inteira';
}

export const START_NAME = 'Início';
export const END_NAME = 'Fim';

/**
 * Areas of a track: once it has a point, the points split it from start to end — with a point
 * A: "Início → A" and "A → Fim"; add B after it: "Início → A", "A → B", "B → Fim". No points,
 * no areas. A point on the very start or end makes no empty area there. The end needs the
 * track's length (`durationMs`); without it the last area is left out.
 */
export function areasOf(points: PlaybackPoint[], durationMs: number | null) {
  if (points.length === 0) return [];
  const sorted = [...points].sort((a, b) => a.ms - b.ms);
  const last = sorted[sorted.length - 1]!;
  const bounds: PlaybackPoint[] = [
    ...(sorted[0]!.ms >= 1 ? [{ id: '@start', name: START_NAME, ms: 0 }] : []),
    ...sorted,
    ...(durationMs !== null && durationMs - last.ms >= 1
      ? [{ id: '@end', name: END_NAME, ms: durationMs }]
      : []),
  ];
  return bounds.slice(1).map((to, i) => ({ from: bounds[i]!, to }));
}
