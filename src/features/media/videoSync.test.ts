import { describe, expect, it } from 'vitest';
import {
  initialVideoSync,
  VIDEO_MAX_RATE_DELTA,
  VIDEO_SEEK_MS,
  videoStep,
  type VideoSyncState,
} from './videoSync';

const base: VideoSyncState = { rate: 1, seekLeadMs: 150, learnLead: false };

describe('videoStep', () => {
  it('leaves small drift alone (no rate flapping on measurement noise)', () => {
    expect(videoStep(base, 10_000, 30)).toEqual({ state: base, action: { kind: 'none' } });
    expect(videoStep(base, 10_000, -40).action).toEqual({ kind: 'none' });
  });

  it('nudges the rate proportionally to the drift', () => {
    const behind = videoStep(base, 10_000, -150);
    expect(behind.action).toEqual({ kind: 'rate', rate: 1.05 });
    const ahead = videoStep(base, 10_000, 90);
    expect(ahead.action).toEqual({ kind: 'rate', rate: 0.97 });
  });

  it('caps the rate change', () => {
    const r = videoStep(base, 10_000, -(VIDEO_SEEK_MS - 1));
    expect(r.action).toEqual({ kind: 'rate', rate: 1 + VIDEO_MAX_RATE_DELTA });
  });

  it('keeps nudging until the drift is really gone, then returns to 1', () => {
    const nudging = { ...base, rate: 1.02 };
    expect(videoStep(nudging, 10_000, -25).state.rate).toBe(1.01);
    expect(videoStep(nudging, 10_000, -10)).toEqual({
      state: { ...nudging, rate: 1 },
      action: { kind: 'rate', rate: 1 },
    });
  });

  it('does not repeat the same rate', () => {
    const r = videoStep({ ...base, rate: 1.05 }, 10_000, -150);
    expect(r.action).toEqual({ kind: 'none' });
  });

  it('seeks only for large drift, aiming ahead by the learned lead', () => {
    const r = videoStep(base, 10_000, -VIDEO_SEEK_MS);
    expect(r.action).toEqual({ kind: 'seek', toMs: 10_150 });
    expect(r.state).toEqual({ rate: 1, seekLeadMs: 150, learnLead: true });
  });

  it('learns the seek lead from the first measurement after a seek', () => {
    // Still 200 ms behind after seeking → aim 160 ms further next time.
    const after = videoStep({ ...base, learnLead: true }, 20_000, -200);
    expect(after.state.seekLeadMs).toBe(310);
    expect(after.state.learnLead).toBe(false);
    // Overshot → aim less far, never below zero.
    expect(videoStep({ ...base, learnLead: true }, 20_000, 400).state.seekLeadMs).toBe(0);
  });

  it('starts from a sane default', () => {
    expect(initialVideoSync()).toEqual(base);
  });
});
