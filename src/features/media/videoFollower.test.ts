import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackRow } from './timeline';
import { VideoFollower } from './videoSync';

/**
 * A <video> on a slow phone: seeking takes `seekMs` (the decoder restarts from a keyframe)
 * and play() takes `startMs` before frames move. The position advances in fake time.
 */
class SlowVideo extends EventTarget {
  paused = true;
  seeking = false;
  readyState = 4;
  playbackRate = 1;
  volume = 1;
  muted = false;
  duration = 60;
  seeks = 0;
  private pos = 0;
  private movingAt = Infinity;
  private seekTimer: ReturnType<typeof setTimeout> | null = null;
  private last = performance.now();

  constructor(
    private readonly seekMs: number,
    private readonly startMs: number,
  ) {
    super();
    setInterval(() => this.advance(), 5);
  }

  private advance() {
    const now = performance.now();
    if (!this.paused && !this.seeking && now >= this.movingAt) {
      this.pos += ((now - Math.max(this.last, this.movingAt)) / 1000) * this.playbackRate;
    }
    this.last = now;
  }

  get currentTime() {
    this.advance();
    return this.pos;
  }
  set currentTime(t: number) {
    this.seeks++;
    this.seeking = true;
    this.readyState = 1;
    this.dispatchEvent(new Event('seeking'));
    if (this.seekTimer) clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(() => {
      this.pos = t;
      this.last = performance.now();
      this.seeking = false;
      this.readyState = 4;
      this.dispatchEvent(new Event('seeked'));
    }, this.seekMs);
  }

  play() {
    if (this.paused) {
      this.advance();
      this.paused = false;
      this.movingAt = performance.now() + this.startMs;
    }
    return Promise.resolve();
  }
  pause() {
    this.advance();
    this.paused = true;
  }
}

const row = (startedAt: number): PlaybackRow => ({
  channel: 'video',
  asset_id: 'a',
  status: 'playing',
  token: 't',
  started_at: startedAt,
  offset_ms: 0,
  loop: false,
  volume: 1,
  fade_in_ms: 0,
  fade_out_ms: 0,
  transition: 'crossfade',
  start_with: null,
  stop_audio: false,
  from_ms: null,
  to_ms: null,
  loop_mode: 'queue',
  queue: [],
  queue_current: null,
  rev: 0,
  updated_at: '',
});

function follow(video: SlowVideo, r: PlaybackRow) {
  const clock = { offset: 0, now: () => performance.timeOrigin + performance.now() };
  const f = new VideoFollower({
    el: video as unknown as HTMLVideoElement,
    clock,
    getRow: () => r,
    getVolume: () => 1,
    onMutedByBrowser: () => {},
  });
  f.start();
  const drift = () => video.currentTime * 1000 - (clock.now() - r.started_at!);
  return { f, drift };
}

describe('VideoFollower on a slow device', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('absorbs a slow start without seeking, and converges', () => {
    const video = new SlowVideo(900, 400);
    const now = performance.timeOrigin + performance.now();
    const { f, drift } = follow(video, row(now + 600));
    vi.advanceTimersByTime(600 + 8000);
    expect(video.seeks).toBe(0);
    expect(Math.abs(drift())).toBeLessThan(50);
    f.stop();
  });

  it('joining late: a couple of seeks (learning the seek delay), not a seek storm', () => {
    const video = new SlowVideo(900, 400);
    const now = performance.timeOrigin + performance.now();
    const { f, drift } = follow(video, row(now - 5000));
    vi.advanceTimersByTime(12_000);
    expect(video.seeks).toBeLessThanOrEqual(3);
    expect(Math.abs(drift())).toBeLessThan(50);
    // And it stays put.
    const seeks = video.seeks;
    vi.advanceTimersByTime(10_000);
    expect(video.seeks).toBe(seeks);
    expect(Math.abs(drift())).toBeLessThan(50);
    f.stop();
  });
});
