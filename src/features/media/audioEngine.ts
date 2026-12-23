import { RateFollower } from './audioSync';
import { itemRange, positionAt, type PlaybackRow } from './timeline';

export type AudioChannel = 'music' | 'ambience' | 'sfx' | 'video';

/** Shortest ramp: avoids clicks when a sound starts or stops. */
const DECLICK_S = 0.04;
/** Re-scheduling the same track (drift fix, loop toggle): a quick, inaudible swap. */
const SWAP_S = 0.05;
const PAUSE_FADE_S = 0.3;
/** "Parar efeitos": a short fade, so nothing cuts off with a click. */
const SFX_STOP_S = 0.15;
const DUCK_LEVEL = 0.2;
/** Minimum time between scheduling and starting a sound. */
const SCHEDULE_MARGIN_S = 0.05;

type FadeRow = Pick<
  PlaybackRow,
  'status' | 'started_at' | 'offset_ms' | 'loop' | 'fade_in_ms' | 'fade_out_ms' | 'transition'
> &
  Partial<Pick<PlaybackRow, 'from_ms' | 'to_ms'>>;

interface Voice {
  key: string;
  assetId: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** AudioContext time at which media position `offsetMs` played. */
  ctxStart: number;
  offsetMs: number;
  durationMs: number;
  loop: boolean;
  /** The part that plays (and repeats, when looping): [rangeStart, rangeEnd) ms. */
  rangeStart: number;
  rangeEnd: number;
  /**
   * Position bookkeeping with a variable playback rate: at ctx time `anchorCtx` the source was
   * at (unwrapped) media position `anchorMs`, playing at `rate`.
   */
  anchorCtx: number;
  anchorMs: number;
  rate: number;
  follower: RateFollower;
}

/**
 * Web Audio playback for music, ambience and sound effects. Starts are scheduled on the
 * AudioContext clock (sample-accurate), converted from the shared server clock, and
 * compensated for the device's output latency.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private out: Record<AudioChannel, GainNode> | null = null;
  private voices: Partial<Record<'music' | 'ambience', Voice>> = {};
  private localVolume: Record<AudioChannel, number> = { music: 1, ambience: 1, sfx: 1, video: 1 };
  private gmVolume: Record<AudioChannel, number> = { music: 1, ambience: 1, sfx: 1, video: 1 };
  private ducked = false;
  /** The GM is previewing a track in the points editor: the session goes quiet here. */
  private previewing = false;

  get unlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** Must be called from a user gesture (browser autoplay rules). */
  async unlock(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      const mk = () => {
        const g = this.ctx!.createGain();
        g.connect(this.ctx!.destination);
        return g;
      };
      this.out = { music: mk(), ambience: mk(), sfx: mk(), video: mk() };
      this.applyVolumes();
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    if (!this.ctx) await this.unlock();
    return this.ctx!.decodeAudioData(data);
  }

  /** Seconds between scheduling a sound and hearing it on this device (estimate). */
  private outputLatency(): number {
    const c = this.ctx as (AudioContext & { outputLatency?: number }) | null;
    return c ? (c.outputLatency ?? c.baseLatency ?? 0) : 0;
  }

  /**
   * The context time of the sample leaving the speakers right now. Measured by the browser
   * (getOutputTimestamp) where available — the reported latency alone is a coarse estimate
   * that some browsers update mid-playback, which would look like the music jumped.
   */
  private heardCtxTime(): number {
    const ctx = this.ctx!;
    const ts = ctx.getOutputTimestamp?.();
    if (ts && ts.contextTime !== undefined && ts.performanceTime) {
      const t = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
      // Sanity: it can't be ahead of the render clock, nor absurdly far behind it.
      if (t <= ctx.currentTime + 0.005 && t > ctx.currentTime - 1) return t;
    }
    return ctx.currentTime - this.outputLatency();
  }

  /**
   * Play (or keep playing) `buffer` on a channel according to the playback row.
   * `key` identifies the request (asset + token + start); the same key is a no-op.
   */
  play(
    channel: 'music' | 'ambience',
    key: string,
    assetId: string,
    buffer: AudioBuffer,
    row: FadeRow,
    serverNow: number,
  ): void {
    if (!this.ctx || !this.out) return;
    const current = this.voices[channel];
    if (current?.key === key) return;

    const durationMs = buffer.duration * 1000;
    const range = itemRange(row, durationMs);
    const rangeStart = range.start;
    const rangeEnd = range.end ?? durationMs;
    const pos = positionAt(row, serverNow, durationMs);
    if (!pos.active) {
      this.stop(channel);
      return;
    }

    // A sample handed to start() at ctx time t is heard L seconds later.
    // Goal: the sound leaving the speakers matches the shared timeline.
    const now = this.ctx.currentTime;
    const L = Math.max(0, now - this.heardCtxTime());
    const ahead = pos.waitMs / 1000 - L; // seconds until we must call start for an on-time sound
    let when: number;
    let offsetMs: number;
    if (pos.waitMs > 0 && ahead >= SCHEDULE_MARGIN_S) {
      // On time: start exactly at the scheduled instant, from the start position.
      when = now + ahead;
      offsetMs = pos.positionMs;
    } else {
      // Late (or joining mid-track): start shortly, already at the position due by then.
      when = now + SCHEDULE_MARGIN_S;
      const due = positionAt(row, serverNow + (SCHEDULE_MARGIN_S + L) * 1000, durationMs);
      if (!due.active) {
        this.stop(channel);
        return;
      }
      offsetMs = due.positionMs;
    }

    const gain = this.ctx.createGain();
    gain.connect(this.out[channel]);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = row.loop;
    if (row.loop) {
      // Repeats the item only: an area, or the track from a point to its end.
      source.loopStart = rangeStart / 1000;
      source.loopEnd = rangeEnd < durationMs ? rangeEnd / 1000 : 0;
    }
    source.connect(gain);

    // Fade in, from the shared timeline: everyone (late joiners too, and re-schedules) gets the
    // same level at the same moment. Measured on the unwrapped position, so loops don't re-fade.
    const serverAtWhen = serverNow + (when - now + L) * 1000;
    const sinceStart = row.offset_ms + (serverAtWhen - (row.started_at ?? serverAtWhen));
    const fadeIn = row.fade_in_ms;
    let fadeInEnd = when + DECLICK_S;
    gain.gain.setValueAtTime(0, when);
    if (fadeIn > 0 && sinceStart < fadeIn) {
      gain.gain.setValueAtTime(Math.max(0, sinceStart) / fadeIn, when);
      fadeInEnd = when + (fadeIn - Math.max(0, sinceStart)) / 1000;
    }
    gain.gain.linearRampToValueAtTime(1, fadeInEnd);
    // Fade out at the natural end of a non-looping item (the track's end or the area's).
    if (!row.loop && row.fade_out_ms > 0) {
      const endAt = when + (rangeEnd - offsetMs) / 1000;
      const fadeFrom = Math.max(fadeInEnd, endAt - row.fade_out_ms / 1000);
      if (fadeFrom < endAt) {
        gain.gain.setValueAtTime(1, fadeFrom);
        gain.gain.linearRampToValueAtTime(0, endAt);
      }
    }
    if (!row.loop && rangeEnd < durationMs) {
      // An area stops at its end.
      source.start(when, offsetMs / 1000, Math.max(0, rangeEnd - offsetMs) / 1000);
    } else {
      source.start(when, offsetMs / 1000);
    }

    if (current) {
      if (current.assetId !== assetId) {
        // A different track replaces this one: crossfade from the new start, or (sequence)
        // fade out so it's silent exactly when the new one starts.
        const out = Math.max(SWAP_S, row.fade_out_ms / 1000);
        const from = row.transition === 'sequence' ? Math.max(now, when - out) : when;
        this.fadeOut(current, out, from);
      } else {
        this.fadeOut(current, SWAP_S, when);
      }
    }
    this.voices[channel] = {
      key,
      assetId,
      source,
      gain,
      ctxStart: when,
      offsetMs,
      durationMs,
      loop: row.loop,
      rangeStart,
      rangeEnd,
      anchorCtx: when,
      anchorMs: offsetMs,
      rate: 1,
      follower: new RateFollower(),
    };
    source.onended = () => {
      if (this.voices[channel]?.source === source) delete this.voices[channel];
    };
  }

  /** Stop a channel, fading out over `fadeS` seconds (the row's fade-out when stopped). */
  stop(channel: 'music' | 'ambience', fadeS = DECLICK_S): void {
    const v = this.voices[channel];
    if (!v) return;
    this.fadeOut(v, Math.max(DECLICK_S, fadeS));
    delete this.voices[channel];
  }

  /** Pausing: short fade, the position was already captured. */
  pause(channel: 'music' | 'ambience'): void {
    this.stop(channel, PAUSE_FADE_S);
  }

  /** Fade a voice to silence over `seconds`, starting at ctx time `from` (default: now). */
  private fadeOut(v: Voice, seconds: number, from?: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const start = Math.max(t, from ?? t);
    // Hold the level it has now (cancelScheduledValues alone would jump to the last set value).
    const level = v.gain.gain.value;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(level, t);
    v.gain.gain.setValueAtTime(level, start);
    v.gain.gain.linearRampToValueAtTime(0, start + seconds);
    try {
      v.source.stop(start + seconds + 0.05);
    } catch {
      // already stopped
    }
  }

  /** Unwrapped media position (ms) the voice is at, at context time `t`. */
  private positionAtCtx(v: Voice, t: number): number {
    if (t <= v.ctxStart) return v.offsetMs;
    return v.anchorMs + (t - v.anchorCtx) * 1000 * v.rate;
  }

  /** Media position (ms) of a channel as heard right now on this device. */
  position(channel: 'music' | 'ambience'): number | null {
    const v = this.voices[channel];
    if (!v || !this.ctx) return null;
    const pos = this.positionAtCtx(v, this.heardCtxTime());
    if (pos < v.rangeEnd) return pos;
    const len = v.rangeEnd - v.rangeStart;
    return v.loop && len > 0 ? v.rangeStart + ((pos - v.rangeStart) % len) : v.rangeEnd;
  }

  /** Change a voice's playback rate from now on, keeping the position bookkeeping exact. */
  private setRate(v: Voice, rate: number): void {
    const t = this.ctx!.currentTime;
    v.anchorMs = this.positionAtCtx(v, t);
    v.anchorCtx = Math.max(t, v.ctxStart);
    v.rate = rate;
    v.source.playbackRate.setValueAtTime(rate, v.anchorCtx);
  }

  /**
   * How far this device is from where the shared timeline says it should be (ms, + = ahead).
   * Accounts for output latency: what matters is when the sound leaves the speakers.
   */
  drift(channel: 'music' | 'ambience', row: PlaybackRow, serverNow: number): number | null {
    const v = this.voices[channel];
    const actual = this.position(channel);
    if (!v || actual === null) return null;
    const expected = positionAt(row, serverNow, v.durationMs);
    if (!expected.active || expected.waitMs > 0) return null;
    let d = actual - expected.positionMs;
    const len = v.rangeEnd - v.rangeStart;
    if (v.loop && len > 0 && Math.abs(d) > len / 2) d -= Math.sign(d) * len;
    return d;
  }

  /**
   * Keep the channel on the timeline: small drift is absorbed by a tiny playback-rate change
   * (inaudible), only a large jump re-starts the track. Returns true if it re-started.
   */
  correctDrift(
    channel: 'music' | 'ambience',
    row: PlaybackRow,
    buffer: AudioBuffer,
    serverNow: number,
  ): boolean {
    const d = this.drift(channel, row, serverNow);
    const v = this.voices[channel];
    if (d === null || !v) return false;
    const action = v.follower.update(d);
    if (action.kind === 'rate') this.setRate(v, action.rate);
    if (action.kind !== 'resync') return false;
    // Same asset → play() swaps the voices quickly (no fade-in replay: it's timeline-based).
    const resyncs = v.follower.resyncs;
    this.play(channel, `${v.key}#${Math.round(serverNow)}`, v.assetId, buffer, row, serverNow);
    const next = this.voices[channel];
    if (next && next !== v) next.follower.resyncs = resyncs;
    return true;
  }

  /** Sync diagnostics for a channel (shown to the GM, used by tests). */
  syncInfo(channel: 'music' | 'ambience') {
    const v = this.voices[channel];
    return v ? { rate: v.rate, drift: v.follower.drift, resyncs: v.follower.resyncs } : null;
  }

  /** A sound effect, at the GM's effect volume (0..1) times this device's own. */
  playSfx(buffer: AudioBuffer, volume = 1): void {
    if (!this.ctx || !this.out) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gain);
    gain.connect(this.out.sfx);
    const sound = { source, gain };
    this.sfx.add(sound);
    source.onended = () => {
      if (this.sfx.delete(sound)) this.onSfxCount?.(this.sfx.size);
    };
    source.start();
    this.onSfxCount?.(this.sfx.size);
  }

  /** Sound effects playing on this device right now (and a listener for changes). */
  private sfx = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>();
  onSfxCount: ((count: number) => void) | null = null;
  get sfxPlaying(): number {
    return this.sfx.size;
  }

  /** Every sound effect fades out quickly and stops. */
  stopSfx(): void {
    if (!this.ctx || this.sfx.size === 0) return;
    const t = this.ctx.currentTime;
    for (const { source, gain } of this.sfx) {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(0, t + SFX_STOP_S);
      try {
        source.stop(t + SFX_STOP_S + 0.02);
      } catch {
        // already stopped
      }
    }
    this.sfx.clear();
    this.onSfxCount?.(0);
  }

  setLocalVolume(channel: AudioChannel, v: number): void {
    this.localVolume[channel] = v;
    this.applyVolumes();
  }

  setGmVolume(channel: AudioChannel, v: number): void {
    this.gmVolume[channel] = v;
    this.applyVolumes();
  }

  /** Lower music and ambience while a cutscene plays. */
  setDucked(on: boolean): void {
    this.ducked = on;
    this.applyVolumes();
  }

  /** Points editor preview on this device: music and ambience drop out of the way. */
  setPreviewing(on: boolean): void {
    this.previewing = on;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.out) return;
    const t = this.ctx.currentTime;
    for (const ch of ['music', 'ambience', 'sfx', 'video'] as const) {
      const bed = ch === 'music' || ch === 'ambience';
      const duck = (this.ducked && bed ? DUCK_LEVEL : 1) * (this.previewing && bed ? 0.1 : 1);
      const target = this.localVolume[ch] * this.gmVolume[ch] * duck;
      this.out[ch].gain.cancelScheduledValues(t);
      this.out[ch].gain.setTargetAtTime(target, t, 0.15);
    }
  }

  /** Combined volume for the video element (it doesn't go through Web Audio). */
  videoVolume(): number {
    return this.localVolume.video * this.gmVolume.video;
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.out = null;
    this.voices = {};
  }
}
