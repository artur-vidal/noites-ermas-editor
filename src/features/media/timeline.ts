/**
 * Pure timing logic for synchronized playback. All times are milliseconds.
 * "Server time" = the shared clock (see clock.ts); every client converts it to its own clocks.
 */

export type Channel = 'music' | 'ambience' | 'video';
export type PlaybackStatus = 'idle' | 'preparing' | 'playing' | 'paused';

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

export function positionAt(
  row: Pick<PlaybackRow, 'status' | 'started_at' | 'offset_ms' | 'loop'>,
  serverNow: number,
  durationMs: number | null,
): Position {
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
  if (durationMs && durationMs > 0) {
    if (row.loop) pos %= durationMs;
    else if (pos >= durationMs)
      return { positionMs: durationMs, waitMs: 0, ended: true, active: false };
  }
  return { positionMs: pos, waitMs: 0, ended: false, active: true };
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
