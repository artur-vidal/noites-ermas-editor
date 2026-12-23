import { describe, expect, it } from 'vitest';
import { binPeaks, storedPeaks } from './peaks';

const pcm = (...channels: number[][]) => ({
  numberOfChannels: channels.length,
  length: channels[0]!.length,
  getChannelData: (c: number) => Float32Array.from(channels[c]!),
});

describe('waveform peaks', () => {
  it('takes the loudest sample of each bin, across channels', () => {
    const src = pcm([0.1, -0.5, 0.2, 0.0], [0.0, 0.1, -0.9, 0.3]);
    expect(Array.from(binPeaks(src, 2))).toEqual([0.5, Math.fround(0.9)]);
  });

  it('stores integers scaled so the loudest bar is 100', () => {
    expect(storedPeaks(pcm([0.2, 0.4, 0.1, 0.8]), 4)).toEqual([25, 50, 13, 100]);
    expect(storedPeaks(pcm([0, 0, 0, 0]), 2)).toEqual([0, 0]);
  });

  it('handles more bins than samples', () => {
    expect(storedPeaks(pcm([0.5, 1]), 4)).toHaveLength(4);
  });
});
