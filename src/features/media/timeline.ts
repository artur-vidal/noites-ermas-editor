/**
 * Pure timing logic for synchronized playback. All times are milliseconds.
 * "Server time" = the shared clock (see clock.ts); every client converts it to its own clocks.
 */

export type Channel = 'music' | 'ambience' | 'video';
export type PlaybackStatus = 'idle' | 'preparing' | 'playing' | 'paused';
/** Music loop button: off, repeat the queue (with an empty queue: this item), repeat this item. */
export type LoopMode = 'off' | 'queue' | 'one';

/** One entry of the music queue: a whole track, a track from a point, or an area. */
export interface QueueItem {
  id: string;
  asset_id: string;
  from_ms: number | null;
  to_ms: number | null;
}

export interface PlaybackRow {
  channel: Channel;
  asset_id: string | null;
  status: PlaybackStatus;
  token: string | null;
  started_at: number | null;
  offset_ms: number;
  loop: boolean;
  volume: number;
  /** Fade at the start of the track / at stop, natural end, or when replaced (ms). */
  fade_in_ms: number;
  fade_out_ms: number;
  /** How a new music replaces the one playing: overlap, or fade out first and then in. */
  transition: 'crossfade' | 'sequence';
  /** Music started together with the cutscene (continues after it ends). */
  start_with: 'video' | null;
  /** Cutscene: stop the music and ambience when it starts (instead of pausing the music). */
  stop_audio: boolean;
  /** Music: the item plays from `from_ms` (null = start) to `to_ms` (null = end of the track). */
  from_ms: number | null;
  to_ms: number | null;
  /** Music: what the loop button says; `loop` is derived from it and the queue. */
  loop_mode: LoopMode;
  /** Music: the queue, a playlist: items stay in it after they play. */
  queue: QueueItem[];
  /** Music: id of the queue item playing now (null: a track from the library, outside it). */
  queue_current: string | null;
  /** Bumped by the server on every change; older realtime echoes are ignored. */
  rev: number;
  updated_at: string;
}

/** Milliseconds the controller schedules ahead, so every client receives the start in time. */
export const START_LEAD_MS = 600;

// ---------------------------------------------------------------------------
// Clock offset (NTP-style): pick the sample with the smallest round trip.
// ---------------------------------------------------------------------------

export interface ClockSample {
  /** Local time when the request was sent / the answer arrived. */
  sent: number;
  received: number;
  /** Server time in the answer. */
  server: number;
}

/** Offset to add to local time to get server time, and its uncertainty (half the RTT). */
export function estimateOffset(samples: ClockSample[]): { offset: number; error: number } {
  if (samples.length === 0) return { offset: 0, error: Infinity };
  const best = samples.reduce((a, b) => (b.received - b.sent < a.received - a.sent ? b : a));
  const rtt = best.received - best.sent;
  return { offset: best.server - (best.sent + rtt / 2), error: rtt / 2 };
}

// ---------------------------------------------------------------------------
// Where playback should be right now.
// ---------------------------------------------------------------------------

export interface Position {
  /** Position in the media (ms). */
  positionMs: number;
  /** > 0 when the scheduled start is still in the future. */
  waitMs: number;
  /** Non-looping media that already finished. */
  ended: boolean;
  /** Should be producing sound/picture now (or after waitMs). */
  active: boolean;
}

type TimedRow = Pick<PlaybackRow, 'status' | 'started_at' | 'offset_ms' | 'loop'> &
  Partial<Pick<PlaybackRow, 'from_ms' | 'to_ms'>>;

/** The part of the media that plays: [start, end) in ms (end null = unknown duration). */
export function itemRange(
  row: Partial<Pick<PlaybackRow, 'from_ms' | 'to_ms'>>,
  durationMs: number | null,
): { start: number; end: number | null } {
  const start = row.from_ms ?? 0;
  const end = row.to_ms ?? (durationMs && durationMs > 0 ? durationMs : null);
  return { start, end: end !== null && end > start ? end : null };
}

export function positionAt(row: TimedRow, serverNow: number, durationMs: number | null): Position {
  if (row.status === 'paused') {
    return { positionMs: row.offset_ms, waitMs: 0, ended: false, active: false };
  }
  if (row.status !== 'playing' || row.started_at === null) {
    return { positionMs: 0, waitMs: 0, ended: false, active: false };
  }
  const elapsed = serverNow - row.started_at;
  if (elapsed < 0) {
    return { positionMs: row.offset_ms, waitMs: -elapsed, ended: false, active: true };
  }
  let pos = row.offset_ms + elapsed;
  const { start, end } = itemRange(row, durationMs);
  if (end !== null && pos >= end) {
    if (row.loop) pos = start + ((pos - start) % (end - start));
    else return { positionMs: end, waitMs: 0, ended: true, active: false };
  }
  return { positionMs: pos, waitMs: 0, ended: false, active: true };
}

/**
 * Server time at which a playing, non-looping item reaches its end (null when it loops, isn't
 * playing, or its length is unknown). The queue advances from here.
 */
export function itemEndsAt(row: TimedRow, durationMs: number | null): number | null {
  if (row.status !== 'playing' || row.started_at === null || row.loop) return null;
  const { end } = itemRange(row, durationMs);
  if (end === null) return null;
  return row.started_at + Math.max(0, end - row.offset_ms);
}

type QueueRow = Pick<PlaybackRow, 'loop_mode' | 'queue'> &
  Partial<Pick<PlaybackRow, 'queue_current'>>;

/** Index of the queue item playing now (-1: none, or a track from outside the queue). */
export const currentIndex = (row: QueueRow) =>
  row.queue_current ? row.queue.findIndex((q) => q.id === row.queue_current) : -1;

/**
 * Whether the music channel repeats its current item, from the loop button and the queue:
 * "one" always; "queue" when there is nothing else to go to (an empty queue, or a queue of
 * just the item playing).
 */
export function musicLoops(row: QueueRow): boolean {
  if (row.loop_mode === 'one') return true;
  if (row.loop_mode !== 'queue') return false;
  const others = row.queue.length - (currentIndex(row) >= 0 ? 1 : 0);
  return others === 0;
}

/**
 * The queue item that plays after the current one, or null: the one after it in the queue;
 * after the last, the first again when the loop button repeats the queue. A track played
 * from the library (outside the queue) is followed by the queue's first item. Items whose
 * track can't play now (`playable` says no: points outside its Início–Fim) are skipped.
 */
export function nextItem(
  row: QueueRow,
  playable: (assetId: string) => boolean = () => true,
): QueueItem | null {
  if (musicLoops(row)) return null;
  const i = currentIndex(row);
  const n = row.queue.length;
  const order: number[] = [];
  for (let k = i + 1; k < n; k++) order.push(k);
  if (row.loop_mode === 'queue') for (let k = 0; k <= i; k++) order.push(k);
  const k = order.find((x) => playable(row.queue[x]!.asset_id));
  return k === undefined ? null : row.queue[k]!;
}

// ---------------------------------------------------------------------------
// Readiness: who still has to finish loading before the GM can start.
// ---------------------------------------------------------------------------

export interface ClientState {
  key: string;
  username: string;
  /** Clicked "Entrar na sessão" (audio unlocked). */
  joined: boolean;
  /** Token of the request this client has fully loaded, per channel. */
  ready: Partial<Record<Channel, string | null>>;
}

export function readiness(clients: ClientState[], channel: Channel, token: string | null) {
  const joined = clients.filter((c) => c.joined);
  const ready = joined.filter((c) => token !== null && c.ready[channel] === token);
  const waiting = joined.filter((c) => !ready.includes(c));
  return { joined, ready, waiting, allReady: token !== null && waiting.length === 0 };
}
