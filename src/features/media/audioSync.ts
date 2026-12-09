/**
 * Keeps a playing track on the shared timeline without audible jumps.
 *
 * A device's audio clock never runs at exactly the same speed as the system clock the shared
 * timeline is based on (crystals differ; Bluetooth/USB outputs and some phones differ by up to
 * a few tenths of a percent). So a track that started perfectly slowly walks off the timeline.
 * Re-starting it at the right position each time fixes the position but is heard as a hiccup —
 * repeated every few seconds on a fast-drifting device. Instead, the playback rate is nudged
 * (at most ±0.3%, about 5 cents: inaudible) until the drift is gone; only a large jump (seek,
 * suspended tab) re-starts the track.
 *
 * Measurements are smoothed first: a single noisy reading (clock re-sync, latency update)
 * must not swing the rate.
 */

/** Beyond this drift (ms) the track is re-started at the right position. */
export const AUDIO_RESYNC_MS = 250;
/** The rate correction removes the drift in roughly this long (ms). */
export const AUDIO_CATCHUP_MS = 8000;
/** Largest rate change (0.3% ≈ 5 cents, below what ears notice in music). */
export const AUDIO_MAX_RATE_DELTA = 0.003;
/** Weight of a new measurement in the smoothed drift. */
const SMOOTHING = 0.35;
/** Rate steps: avoid touching the source for differences nobody could measure. */
const RATE_STEP = 0.0001;

export type AudioAction = { kind: 'none' } | { kind: 'rate'; rate: number } | { kind: 'resync' };

export class RateFollower {
  rate = 1;
  /** Smoothed drift (ms, + = ahead of the timeline). */
  drift: number | null = null;
  resyncs = 0;

  /** Feed one drift measurement (ms); returns what to do with the voice. */
  update(measuredMs: number): AudioAction {
    if (Math.abs(measuredMs) >= AUDIO_RESYNC_MS) {
      // Confirm with a second reading before jumping (one wild sample shouldn't cause a jump).
      if (this.drift !== null && Math.abs(this.drift) >= AUDIO_RESYNC_MS / 2) {
        this.reset();
        this.resyncs++;
        return { kind: 'resync' };
      }
      this.drift = measuredMs;
      return { kind: 'none' };
    }
    this.drift =
      this.drift === null ? measuredMs : this.drift + SMOOTHING * (measuredMs - this.drift);
    const delta = Math.max(
      -AUDIO_MAX_RATE_DELTA,
      Math.min(AUDIO_MAX_RATE_DELTA, -this.drift / AUDIO_CATCHUP_MS),
    );
    const rate = 1 + Math.round(delta / RATE_STEP) * RATE_STEP;
    if (rate === this.rate) return { kind: 'none' };
    this.rate = rate;
    return { kind: 'rate', rate };
  }

  /** After a (re)start: the new voice plays at the normal rate from the right position. */
  reset(): void {
    this.rate = 1;
    this.drift = null;
  }
}
