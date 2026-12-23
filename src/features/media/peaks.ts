/**
 * Waveform data. The player shows a coarse waveform (stored per track, 0–100 per bar); the
 * playback-points editor builds a fine one from the decoded audio on the GM's device.
 */

/** Bars stored per track for the player's waveform. */
export const PEAK_BARS = 160;

/** Minimal view of an AudioBuffer (so the math can be tested without Web Audio). */
export interface PcmSource {
  numberOfChannels: number;
  length: number;
  getChannelData(channel: number): Float32Array;
}

/** Loudest absolute sample per bin, mixing all channels: `bins` values in 0..1. */
export function binPeaks(src: PcmSource, bins: number): Float32Array {
  const out = new Float32Array(Math.max(0, bins));
  if (bins <= 0 || src.length === 0) return out;
  const per = src.length / bins;
  for (let c = 0; c < src.numberOfChannels; c++) {
    const data = src.getChannelData(c);
    for (let b = 0; b < bins; b++) {
      const from = Math.floor(b * per);
      const to = Math.min(src.length, Math.max(from + 1, Math.floor((b + 1) * per)));
      let max = out[b]!;
      for (let i = from; i < to; i++) {
        const v = Math.abs(data[i]!);
        if (v > max) max = v;
      }
      out[b] = max;
    }
  }
  return out;
}

/** Loudness (root mean square, all channels) per bin: closer to how loud each part sounds. */
export function binRms(src: PcmSource, bins: number): Float32Array {
  const out = new Float32Array(Math.max(0, bins));
  if (bins <= 0 || src.length === 0) return out;
  const per = src.length / bins;
  const sums = new Float64Array(bins);
  const counts = new Float64Array(bins);
  for (let c = 0; c < src.numberOfChannels; c++) {
    const data = src.getChannelData(c);
    for (let b = 0; b < bins; b++) {
      const from = Math.floor(b * per);
      const to = Math.min(src.length, Math.max(from + 1, Math.floor((b + 1) * per)));
      let sum = 0;
      for (let i = from; i < to; i++) sum += data[i]! * data[i]!;
      sums[b] = sums[b]! + sum;
      counts[b] = counts[b]! + (to - from);
    }
  }
  for (let b = 0; b < bins; b++) out[b] = counts[b] ? Math.sqrt(sums[b]! / counts[b]!) : 0;
  return out;
}

/**
 * Stored waveform: PEAK_BARS integers 0–100 of loudness (RMS), scaled so the loudest bar is
 * 100. Peaks would flatten a loud, compressed track into a solid block.
 */
export function storedPeaks(src: PcmSource, bars = PEAK_BARS): number[] {
  const raw = binRms(src, bars);
  let max = 0;
  for (const v of raw) if (v > max) max = v;
  if (max === 0) return Array.from(raw, () => 0);
  return Array.from(raw, (v) => Math.round((v / max) * 100));
}

/**
 * Decodes audio without a running AudioContext (no click needed): the GM can see a track's
 * waveform without joining the session.
 */
export function decodeOffline(data: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, 1, 44_100);
  return ctx.decodeAudioData(data);
}
