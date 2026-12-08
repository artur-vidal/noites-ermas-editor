import type { ServerClock } from './clock';
import { positionAt, type PlaybackRow } from './timeline';

/**
 * Keeps a <video> on the shared timeline.
 *
 * Phones are the hard case: starting playback and seeking take hundreds of milliseconds
 * (decoders restart from the previous keyframe), and `currentTime` is coarse. Seeking on every
 * small drift makes the video stall, fall further behind and seek again — a stuttering loop.
 * So: small drift is absorbed by a proportional playback-rate change; seeks happen only for
 * large drift, aim ahead by the seek latency this device has shown, and are followed by a
 * settling pause before the next decision.
 */

/** Drift beyond this (ms) is fixed by jumping. */
export const VIDEO_SEEK_MS = 600;
/** Start nudging the rate past this drift (ms)... */
export const VIDEO_NUDGE_MS = 45;
/** ...and stop once back within this (ms). */
export const VIDEO_SETTLE_MS = 15;
/** The rate change catches up the drift in roughly this long (ms). */
export const VIDEO_CATCHUP_MS = 3000;
export const VIDEO_MAX_RATE_DELTA = 0.08;
/** After a seek finishes, wait this long (ms) before judging the drift again. */
export const VIDEO_SEEK_COOLDOWN_MS = 700;
export const VIDEO_MAX_SEEK_LEAD_MS = 2000;

export interface VideoSyncState {
  rate: number;
  /** How far ahead of the target to seek, learned from this device's seeks (ms). */
  seekLeadMs: number;
  /** The next measurement is the first one after a seek: learn the lead from it. */
  learnLead: boolean;
}

export const initialVideoSync = (): VideoSyncState => ({
  rate: 1,
  seekLeadMs: 150,
  learnLead: false,
});

export type VideoAction =
  { kind: 'none' } | { kind: 'rate'; rate: number } | { kind: 'seek'; toMs: number };

/**
 * One correction decision. `driftMs` = actual − expected position (> 0: the video is ahead).
 * Returns the new state and what to do with the element.
 */
export function videoStep(
  state: VideoSyncState,
  expectedMs: number,
  driftMs: number,
): { state: VideoSyncState; action: VideoAction } {
  let { seekLeadMs } = state;
  if (state.learnLead) {
    // Still behind after the seek → aim further ahead next time (and vice versa).
    seekLeadMs = Math.min(VIDEO_MAX_SEEK_LEAD_MS, Math.max(0, seekLeadMs - driftMs * 0.8));
  }
  const abs = Math.abs(driftMs);

  if (abs >= VIDEO_SEEK_MS) {
    return {
      state: { rate: 1, seekLeadMs, learnLead: true },
      action: { kind: 'seek', toMs: Math.max(0, expectedMs + seekLeadMs) },
    };
  }

  let rate = state.rate;
  if (abs < VIDEO_SETTLE_MS || (rate === 1 && abs < VIDEO_NUDGE_MS)) {
    rate = 1;
  } else {
    const delta = Math.min(
      VIDEO_MAX_RATE_DELTA,
      Math.max(-VIDEO_MAX_RATE_DELTA, -driftMs / VIDEO_CATCHUP_MS),
    );
    // Coarse steps: changing the rate constantly by tiny amounts makes some decoders hiccup.
    rate = Math.round((1 + delta) * 100) / 100;
    if (rate === 1) rate = driftMs > 0 ? 0.99 : 1.01;
  }
  const next = { rate, seekLeadMs, learnLead: false };
  return { state: next, action: rate !== state.rate ? { kind: 'rate', rate } : { kind: 'none' } };
}

const TICK_MS = 200;
/** A frame sample older than this (ms) is stale; fall back to currentTime. */
const FRAME_FRESH_MS = 400;
const localNow = () => performance.timeOrigin + performance.now();

type FrameVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    cb: (now: number, meta: { mediaTime: number; expectedDisplayTime: number }) => void,
  ) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export interface VideoFollowerOptions {
  el: HTMLVideoElement;
  clock: Pick<ServerClock, 'now' | 'offset'>;
  getRow: () => PlaybackRow | null;
  getVolume: () => number;
  /** Autoplay with sound was refused: the video plays muted until the user taps. */
  onMutedByBrowser: (muted: boolean) => void;
}

/** Drives one <video> element from the shared playback row until stopped. */
export class VideoFollower {
  private state = initialVideoSync();
  private timer: ReturnType<typeof setInterval> | null = null;
  private startTimer: ReturnType<typeof setTimeout> | null = null;
  private startKey = '';
  private frameHandle: number | null = null;
  /** Last presented frame: media position and the wall-clock time it reached the screen. */
  private frame: { mediaMs: number; at: number } | null = null;
  private cooldownUntil = 0;
  private playPending = false;
  private stopped = false;

  constructor(private readonly o: VideoFollowerOptions) {}

  start(): void {
    const el = this.o.el;
    el.addEventListener('seeking', this.onSeeking);
    el.addEventListener('seeked', this.onSeeked);
    this.watchFrames();
    this.timer = setInterval(this.tick, TICK_MS);
    this.tick();
  }

  stop(): void {
    this.stopped = true;
    const el = this.o.el as FrameVideo;
    el.removeEventListener('seeking', this.onSeeking);
    el.removeEventListener('seeked', this.onSeeked);
    if (this.frameHandle !== null) el.cancelVideoFrameCallback?.(this.frameHandle);
    if (this.timer) clearInterval(this.timer);
    if (this.startTimer) clearTimeout(this.startTimer);
    el.pause();
    el.playbackRate = 1;
  }

  /** The user tapped "turn sound on" (a gesture, so unmuting is allowed now). */
  unmute(): void {
    this.o.el.muted = false;
    this.o.onMutedByBrowser(false);
    if (this.o.el.paused) this.tick();
  }

  private onSeeking = () => {
    this.frame = null;
  };

  private onSeeked = () => {
    this.frame = null;
    this.cooldownUntil = performance.now() + VIDEO_SEEK_COOLDOWN_MS;
  };

  private watchFrames(): void {
    const el = this.o.el as FrameVideo;
    if (!el.requestVideoFrameCallback) return;
    const onFrame = (_now: number, meta: { mediaTime: number; expectedDisplayTime: number }) => {
      if (this.stopped) return;
      this.frame = {
        mediaMs: meta.mediaTime * 1000,
        at: performance.timeOrigin + meta.expectedDisplayTime,
      };
      this.frameHandle = el.requestVideoFrameCallback!(onFrame);
    };
    this.frameHandle = el.requestVideoFrameCallback(onFrame);
  }

  private durationMs(): number | null {
    const d = this.o.el.duration;
    return Number.isFinite(d) && d > 0 ? d * 1000 : null;
  }

  /** Jump only when meaningfully off (a seek on a phone is expensive). */
  private seekIfFar(toMs: number, toleranceMs: number): void {
    const el = this.o.el;
    if (el.seeking) return;
    if (Math.abs(el.currentTime * 1000 - toMs) > toleranceMs) el.currentTime = toMs / 1000;
  }

  /** (expected, drift) using the most precise measurement available. */
  private measure(row: PlaybackRow): { expectedMs: number; driftMs: number } {
    const dur = this.durationMs();
    const f = this.frame;
    if (f && localNow() - f.at < FRAME_FRESH_MS) {
      const expected = positionAt(row, f.at + this.o.clock.offset, dur).positionMs;
      const nowExpected = positionAt(row, this.o.clock.now(), dur).positionMs;
      return { expectedMs: nowExpected, driftMs: f.mediaMs - expected };
    }
    const expectedMs = positionAt(row, this.o.clock.now(), dur).positionMs;
    return { expectedMs, driftMs: this.o.el.currentTime * 1000 - expectedMs };
  }

  private play(): void {
    if (this.playPending) return;
    const el = this.o.el;
    this.playPending = true;
    el.play()
      .catch((e: unknown) => {
        if ((e as Error)?.name !== 'NotAllowedError' || el.muted) return;
        // No permission to play with sound (no recent tap on this device): play muted, in sync,
        // and let the user turn the sound on.
        el.muted = true;
        this.o.onMutedByBrowser(true);
        return el.play().catch(() => {});
      })
      .finally(() => {
        this.playPending = false;
      });
  }

  private tick = () => {
    if (this.stopped) return;
    const el = this.o.el;
    const row = this.o.getRow();
    if (!row) return;

    const volume = Math.min(1, Math.max(0, this.o.getVolume()));
    if (Math.abs(el.volume - volume) > 0.01) el.volume = volume;

    const pos = positionAt(row, this.o.clock.now(), this.durationMs());
    if (row.status === 'paused' || !pos.active) {
      if (!el.paused) el.pause();
      if (row.status === 'paused') this.seekIfFar(row.offset_ms, 50);
      return;
    }

    if (pos.waitMs > 0) {
      // Hold on the first frame, then start exactly at the scheduled instant.
      if (!el.paused) el.pause();
      this.seekIfFar(pos.positionMs, 30);
      const key = `${row.token}|${row.started_at}|${row.offset_ms}`;
      if (key !== this.startKey) {
        this.startKey = key;
        if (this.startTimer) clearTimeout(this.startTimer);
        this.startTimer = setTimeout(this.tick, pos.waitMs);
      }
      return;
    }

    if (el.paused) {
      // Joining late or resuming: jump (aimed ahead by the start-up delay) only if far off.
      if (Math.abs(el.currentTime * 1000 - pos.positionMs) >= VIDEO_SEEK_MS) {
        this.seekIfFar(pos.positionMs + this.state.seekLeadMs, 0);
        this.state = { ...this.state, learnLead: true };
      }
      this.play();
      return;
    }

    // Mid-seek, buffering, or settling after a seek: measuring now would only mislead.
    if (el.seeking || el.readyState < 3 || performance.now() < this.cooldownUntil) return;

    const { expectedMs, driftMs } = this.measure(row);
    const { state, action } = videoStep(this.state, expectedMs, driftMs);
    this.state = state;
    if (action.kind === 'seek') {
      el.playbackRate = 1;
      el.currentTime = action.toMs / 1000;
    } else if (action.kind === 'rate') {
      el.playbackRate = action.rate;
    }
  };
}
