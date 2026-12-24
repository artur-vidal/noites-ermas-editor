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
  const { start, end } = asset ? trackBounds(asset) : { start: 0, end: null };
  const length = asset?.duration_ms ?? null;
  const near = (ms: number, x: number | null) => x !== null && Math.abs(ms - x) < 1;
  const isStart = (ms: number | null) => ms === null || ms < 1 || near(ms, start);
  // "To the end": its Fim (or the file's own end, for items made before the Fim existed).
  const isEnd = (ms: number | null) => ms === null || near(ms, end) || near(ms, length);
  const name = (ms: number) =>
    isStart(ms)
      ? START_NAME
      : (asset?.points.find((p) => near(p.ms, ms))?.name ?? (isEnd(ms) ? END_NAME : fmtTime(ms)));
  if (isEnd(to)) return isStart(from) ? 'música inteira' : `a partir de ${name(from!)}`;
  return `área ${name(from ?? 0)} → ${name(to!)}`;
}

export const START_NAME = 'Início';
export const END_NAME = 'Fim';

export const START_ID = '@start';
export const END_ID = '@end';

/** The part of a track that plays: from its Início to its Fim (null end: unknown length). */
export function trackBounds(asset: Pick<MediaAsset, 'start_ms' | 'end_ms' | 'duration_ms'>) {
  return { start: asset.start_ms ?? 0, end: asset.end_ms ?? asset.duration_ms ?? null };
}

/**
 * Points outside the track's Início–Fim: while there are any, the track can't play. Without
 * its own Fim nothing is past the end (the stored length is only the metadata's estimate).
 */
export function pointsOutside(
  asset: Pick<MediaAsset, 'points' | 'start_ms' | 'end_ms' | 'duration_ms'>,
): PlaybackPoint[] {
  const start = asset.start_ms ?? 0;
  const end = asset.end_ms ?? null;
  return asset.points.filter((p) => p.ms < start - 0.5 || (end !== null && p.ms > end + 0.5));
}

export const isPlayable = (asset: Parameters<typeof pointsOutside>[0]) =>
  pointsOutside(asset).length === 0;

/**
 * Areas of a track: once it has a point, the points split it from its start ("Início",
 * `startMs`) to its end ("Fim", `endMs`) — with a point A: "Início → A" and "A → Fim"; add B
 * after it: "Início → A", "A → B", "B → Fim". No points, no areas. A point on the start or the
 * end makes no empty area there; points outside the two are left out. Without the end
 * (unknown length) the last area is left out.
 */
export function areasOf(points: PlaybackPoint[], endMs: number | null, startMs = 0) {
  const sorted = [...points]
    .sort((a, b) => a.ms - b.ms)
    .filter((p) => p.ms > startMs - 1 && (endMs === null || p.ms < endMs + 1));
  if (sorted.length === 0) return [];
  const last = sorted[sorted.length - 1]!;
  const bounds: PlaybackPoint[] = [
    ...(sorted[0]!.ms - startMs >= 1 ? [{ id: START_ID, name: START_NAME, ms: startMs }] : []),
    ...sorted,
    ...(endMs !== null && endMs - last.ms >= 1 ? [{ id: END_ID, name: END_NAME, ms: endMs }] : []),
  ];
  return bounds.slice(1).map((to, i) => ({ from: bounds[i]!, to }));
}

/**
 * What an area plays. "Início" and "Fim" are stored as "from the start" / "to the end" (null),
 * so an area always uses the track's start and end as they are when it plays.
 */
export function areaItem({ from, to }: { from: PlaybackPoint; to: PlaybackPoint }) {
  return {
    from_ms: from.id === START_ID ? null : from.ms,
    to_ms: to.id === END_ID ? null : to.ms,
  };
}

/** What the media bucket accepts (supabase/migrations/20261208060000_media.sql). */
const BUCKET_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/aac',
  'audio/mp4',
  'video/mp4',
  'video/webm',
]);

const AUDIO_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  weba: 'audio/webm',
  webm: 'audio/webm',
};
const VIDEO_BY_EXT: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm' };

/**
 * The type a media upload is stored with. Browsers take it from the system's list for the
 * extension, which varies (Windows may call .ogg "application/ogg", or an audio .webm a
 * video); when that isn't one the bucket accepts for this kind, the extension decides.
 * Null: a format the app doesn't take.
 */
export function mediaContentType(
  file: { name: string; type: string },
  kind: 'music' | 'ambience' | 'sfx' | 'video',
): string | null {
  const video = kind === 'video';
  if (BUCKET_TYPES.has(file.type) && file.type.startsWith(video ? 'video/' : 'audio/')) {
    return file.type;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return (video ? VIDEO_BY_EXT : AUDIO_BY_EXT)[ext] ?? null;
}
