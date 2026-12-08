import { positionAt, type PlaybackRow } from './timeline';

export type AudioChannel = 'music' | 'ambience' | 'sfx' | 'video';

const FADE_IN_S = 0.04;
const CROSSFADE_S = 0.8;
const DRIFT_RESYNC_MS = 45;
const DUCK_LEVEL = 0.2;
/** Minimum time between scheduling and starting a sound. */
const SCHEDULE_MARGIN_S = 0.05;

interface Voice {
  key: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** AudioContext time at which media position `offsetMs` played. */
  ctxStart: number;
  offsetMs: number;
  durationMs: number;
  loop: boolean;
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

  /** Seconds between scheduling a sound and hearing it on this device. */
  private outputLatency(): number {
    const c = this.ctx as (AudioContext & { outputLatency?: number }) | null;
    return c ? (c.outputLatency ?? c.baseLatency ?? 0) : 0;
  }

  /**
   * Play (or keep playing) `buffer` on a channel according to the playback row.
   * `key` identifies the request (asset + token + start); the same key is a no-op.
   */
  play(
    channel: 'music' | 'ambience',
    key: string,
    buffer: AudioBuffer,
    row: Pick<PlaybackRow, 'status' | 'started_at' | 'offset_ms' | 'loop'>,
    serverNow: number,
  ): void {
    if (!this.ctx || !this.out) return;
    const current = this.voices[channel];
    if (current?.key === key) return;

    const durationMs = buffer.duration * 1000;
    const pos = positionAt(row, serverNow, durationMs);
    if (!pos.active) {
      this.stop(channel);
      return;
    }

    // A sample handed to start() at ctx time t is heard at t + L (output latency).
    // Goal: the sound leaving the speakers matches the shared timeline.
    const L = this.outputLatency();
    const now = this.ctx.currentTime;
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
    source.connect(gain);

    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(1, when + FADE_IN_S);
    source.start(when, offsetMs / 1000);

    if (current)
      this.fadeOut(current, current.loop && channel === 'music' ? CROSSFADE_S : FADE_IN_S * 3);
    this.voices[channel] = {
      key,
      source,
      gain,
      ctxStart: when,
      offsetMs,
      durationMs,
      loop: row.loop,
    };
    source.onended = () => {
      if (this.voices[channel]?.source === source) delete this.voices[channel];
    };
  }

  stop(channel: 'music' | 'ambience', fadeS = CROSSFADE_S): void {
    const v = this.voices[channel];
    if (!v) return;
    this.fadeOut(v, fadeS);
    delete this.voices[channel];
  }

  private fadeOut(v: Voice, seconds: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0, t + seconds);
    try {
      v.source.stop(t + seconds + 0.05);
    } catch {
      // already stopped
    }
  }

  /** Current media position (ms) of a channel as actually scheduled on this device. */
  position(channel: 'music' | 'ambience'): number | null {
    const v = this.voices[channel];
    if (!v || !this.ctx) return null;
    // What's audible now left start() `L` seconds ago.
    const played = (this.ctx.currentTime - this.outputLatency() - v.ctxStart) * 1000;
    if (played < 0) return v.offsetMs;
    const pos = v.offsetMs + played;
    return v.loop ? pos % v.durationMs : Math.min(pos, v.durationMs);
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
    if (v.loop && Math.abs(d) > v.durationMs / 2) d -= Math.sign(d) * v.durationMs;
    return d;
  }

  /** Re-schedule if this device drifted more than a few ms from the timeline. */
  correctDrift(
    channel: 'music' | 'ambience',
    row: PlaybackRow,
    buffer: AudioBuffer,
    serverNow: number,
  ): boolean {
    const d = this.drift(channel, row, serverNow);
    if (d === null || Math.abs(d) < DRIFT_RESYNC_MS) return false;
    const v = this.voices[channel]!;
    delete this.voices[channel];
    this.play(channel, `${v.key}#${Math.round(serverNow)}`, buffer, row, serverNow);
    this.fadeOut(v, 0.05);
    return true;
  }

  playSfx(buffer: AudioBuffer): void {
    if (!this.ctx || !this.out) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.out.sfx);
    source.start();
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

  private applyVolumes(): void {
    if (!this.ctx || !this.out) return;
    const t = this.ctx.currentTime;
    for (const ch of ['music', 'ambience', 'sfx', 'video'] as const) {
      const duck = this.ducked && (ch === 'music' || ch === 'ambience') ? DUCK_LEVEL : 1;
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
