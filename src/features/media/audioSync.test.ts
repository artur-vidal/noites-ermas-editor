import { describe, expect, it } from 'vitest';
import { AUDIO_MAX_RATE_DELTA, RateFollower } from './audioSync';

/**
 * A device whose audio clock runs `skew` faster than the shared clock, measured once per
 * second with some noise, sometimes with the shared clock re-synced (a step in the reading).
 */
function simulate(opts: {
  skew: number;
  seconds: number;
  noiseMs?: number;
  steps?: Record<number, number>;
}) {
  const f = new RateFollower();
  let actual = 0; // ms of media played on the device
  let expected = 0; // ms the timeline says
  let clockStep = 0;
  const drifts: number[] = [];
  let seed = 1;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return ((seed / 2147483647) * 2 - 1) * (opts.noiseMs ?? 0);
  };
  for (let s = 1; s <= opts.seconds; s++) {
    actual += 1000 * f.rate * (1 + opts.skew);
    expected += 1000;
    clockStep += opts.steps?.[s] ?? 0;
    const real = actual - expected;
    drifts.push(real - clockStep);
    const action = f.update(real - clockStep + noise());
    if (action.kind === 'resync') actual = expected + clockStep;
  }
  return { f, drifts };
}

describe('RateFollower', () => {
  it('holds a fast-drifting device on the timeline without re-starting it', () => {
    // 0.2% skew: the old "re-start past 45 ms" logic hiccuped every ~22 s.
    const { f, drifts } = simulate({ skew: 0.002, seconds: 600, noiseMs: 8 });
    expect(f.resyncs).toBe(0);
    expect(Math.max(...drifts.slice(30).map(Math.abs))).toBeLessThan(25);
    expect(Math.abs(f.rate - 1)).toBeLessThanOrEqual(AUDIO_MAX_RATE_DELTA);
  });

  it('absorbs shared-clock re-syncs (steps of tens of ms) smoothly', () => {
    const { f, drifts } = simulate({
      skew: 0.0005,
      seconds: 300,
      noiseMs: 5,
      steps: { 60: 40, 120: -35, 180: 50 },
    });
    expect(f.resyncs).toBe(0);
    expect(Math.abs(drifts.at(-1)!)).toBeLessThan(15);
  });

  it('re-starts only for a large, confirmed jump', () => {
    const f = new RateFollower();
    expect(f.update(5).kind).not.toBe('resync');
    expect(f.update(900).kind).toBe('none'); // one wild reading: wait
    expect(f.update(900).kind).toBe('resync');
    expect(f.rate).toBe(1);
  });

  it('never changes pitch noticeably', () => {
    const f = new RateFollower();
    f.update(200);
    expect(f.rate).toBeGreaterThanOrEqual(1 - AUDIO_MAX_RATE_DELTA);
  });
});
