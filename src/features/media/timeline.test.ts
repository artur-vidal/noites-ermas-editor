import { describe, expect, it } from 'vitest';
import { estimateOffset, itemEndsAt, musicLoops, positionAt, readiness } from './timeline';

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

describe('items with a range (a point or an area)', () => {
  const area = {
    status: 'playing' as const,
    started_at: 10_000,
    offset_ms: 20_000,
    loop: true,
    from_ms: 20_000,
    to_ms: 30_000,
  };

  it('an area repeats within itself', () => {
    expect(positionAt(area, 15_000, 60_000).positionMs).toBe(25_000);
    expect(positionAt(area, 22_000, 60_000).positionMs).toBe(22_000); // 12 s in → wrapped
  });

  it('a non-repeating area ends at its end', () => {
    expect(positionAt({ ...area, loop: false }, 21_000, 60_000)).toMatchObject({
      ended: true,
      positionMs: 30_000,
    });
    expect(itemEndsAt({ ...area, loop: false }, 60_000)).toBe(20_000);
    expect(itemEndsAt(area, 60_000)).toBeNull();
  });

  it('from a point, a repeating track loops back to that point', () => {
    const fromPoint = { ...area, to_ms: null };
    expect(positionAt(fromPoint, 10_000 + 45_000, 60_000).positionMs).toBe(25_000);
  });

  it('the loop button and the queue decide whether the item repeats', () => {
    expect(musicLoops('one', 3)).toBe(true);
    expect(musicLoops('queue', 0)).toBe(true);
    expect(musicLoops('queue', 2)).toBe(false);
    expect(musicLoops('off', 0)).toBe(false);
  });
});
