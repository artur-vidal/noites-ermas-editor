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
  const start = asset?.start_ms ?? 0;
  const isStart = (ms: number | null) => ms === null || ms < 1 || Math.abs(ms - start) < 1;
  const name = (ms: number | null) =>
    isStart(ms)
      ? START_NAME
      : (asset?.points.find((p) => Math.abs(p.ms - ms!) < 1)?.name ??
        (end !== null && Math.abs(ms! - end) < 1 ? END_NAME : fmtTime(ms)));
  if (to !== null) return `área ${name(from)} → ${name(to)}`;
  if (!isStart(from)) return `a partir de ${name(from)}`;
  return 'música inteira';
}

export const START_NAME = 'Início';
export const END_NAME = 'Fim';

export const START_ID = '@start';

/**
 * Areas of a track: once it has a point, the points split it from its start ("Início",
 * `startMs`) to its end — with a point A: "Início → A" and "A → Fim"; add B after it:
 * "Início → A", "A → B", "B → Fim". No points, no areas. A point on the start or the end makes
 * no empty area there; points before the start are left out. The end needs the track's
 * length (`durationMs`); without it the last area is left out.
 */
export function areasOf(points: PlaybackPoint[], durationMs: number | null, startMs = 0) {
  const sorted = [...points].sort((a, b) => a.ms - b.ms).filter((p) => p.ms > startMs - 1);
  if (sorted.length === 0) return [];
  const last = sorted[sorted.length - 1]!;
  const bounds: PlaybackPoint[] = [
    ...(sorted[0]!.ms - startMs >= 1 ? [{ id: START_ID, name: START_NAME, ms: startMs }] : []),
    ...sorted,
    ...(durationMs !== null && durationMs - last.ms >= 1
      ? [{ id: '@end', name: END_NAME, ms: durationMs }]
      : []),
  ];
  return bounds.slice(1).map((to, i) => ({ from: bounds[i]!, to }));
}

/**
 * What an area plays. An area from "Início" says "from the start" (null), so it always
 * begins at the track's start as it is when it plays, even after the start is edited.
 */
export function areaItem({ from, to }: { from: PlaybackPoint; to: PlaybackPoint }) {
  return { from_ms: from.id === START_ID ? null : from.ms, to_ms: to.ms };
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
