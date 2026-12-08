import { describe, expect, it } from 'vitest';
import { driftCorrection, estimateOffset, positionAt, readiness } from './timeline';

describe('estimateOffset', () => {
  it('uses the sample with the smallest round trip', () => {
    const { offset, error } = estimateOffset([
      { sent: 1000, received: 1300, server: 5200 }, // RTT 300
      { sent: 2000, received: 2040, server: 6020 }, // RTT 40 → offset 4000
      { sent: 3000, received: 3200, server: 7050 },
    ]);
    expect(offset).toBe(4000);
    expect(error).toBe(20);
  });
});

describe('positionAt', () => {
  const playing = { status: 'playing' as const, started_at: 10_000, offset_ms: 0, loop: false };

  it('waits until the scheduled start', () => {
    expect(positionAt(playing, 9_400, 60_000)).toMatchObject({
      waitMs: 600,
      positionMs: 0,
      active: true,
    });
  });

  it('advances with the shared clock (late joiners land in the right spot)', () => {
    expect(positionAt(playing, 25_000, 60_000)).toMatchObject({ positionMs: 15_000, waitMs: 0 });
    expect(positionAt({ ...playing, offset_ms: 2_000 }, 11_000, 60_000).positionMs).toBe(3_000);
  });

  it('loops or ends', () => {
    expect(positionAt({ ...playing, loop: true }, 75_000, 60_000).positionMs).toBe(5_000);
    expect(positionAt(playing, 75_000, 60_000)).toMatchObject({ ended: true, active: false });
  });

  it('holds the position while paused and is silent when idle', () => {
    expect(
      positionAt({ ...playing, status: 'paused', offset_ms: 4_200 }, 99_999, 60_000),
    ).toMatchObject({
      positionMs: 4_200,
      active: false,
    });
    expect(positionAt({ ...playing, status: 'idle' }, 20_000, 60_000).active).toBe(false);
    expect(positionAt({ ...playing, status: 'preparing' }, 20_000, 60_000).active).toBe(false);
  });
});

describe('driftCorrection', () => {
  it.each([
    [10_000, 10_010, null, 1], // in sync
    [10_000, 10_100, null, 0.94], // ahead → slow down
    [10_000, 9_900, null, 1.06], // behind → speed up
    [10_000, 10_400, 10_000, 1], // far off → jump
  ])('expected %i, actual %i', (expected, actual, seekTo, rate) => {
    expect(driftCorrection(expected, actual)).toEqual({ seekTo, rate });
  });
});

describe('readiness', () => {
  const c = (key: string, joined: boolean, token: string | null) => ({
    key,
    username: key,
    joined,
    ready: { music: token },
  });

  it('waits for every client that joined the session', () => {
    const r = readiness(
      [c('ana', true, 't1'), c('bruno', true, null), c('caio', false, null)],
      'music',
      't1',
    );
    expect(r.allReady).toBe(false);
    expect(r.waiting.map((x) => x.key)).toEqual(['bruno']);
    expect(readiness([c('ana', true, 't1'), c('caio', false, null)], 'music', 't1').allReady).toBe(
      true,
    );
  });

  it('ignores readiness for an older request', () => {
    expect(readiness([c('ana', true, 'old')], 'music', 'new').allReady).toBe(false);
  });
});
