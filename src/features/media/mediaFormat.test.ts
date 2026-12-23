import { describe, expect, it } from 'vitest';
import type { MediaAsset } from './controller';
import { areasOf, describeItem } from './mediaFormat';

const pt = (id: string, ms: number) => ({ id, name: id, ms });
const names = (areas: ReturnType<typeof areasOf>) =>
  areas.map(({ from, to }) => `${from.name}→${to.name} ${from.ms}-${to.ms}`);

describe('areas of a track', () => {
  it('no points, no areas', () => {
    expect(areasOf([], 60_000)).toEqual([]);
  });

  it('one point splits the track from start to end', () => {
    expect(names(areasOf([pt('A', 20_000)], 60_000))).toEqual([
      'Início→A 0-20000',
      'A→Fim 20000-60000',
    ]);
  });

  it('each new point splits the area it falls in (in time order)', () => {
    expect(names(areasOf([pt('B', 40_000), pt('A', 20_000)], 60_000))).toEqual([
      'Início→A 0-20000',
      'A→B 20000-40000',
      'B→Fim 40000-60000',
    ]);
  });

  it('a point on the very start or end makes no empty area', () => {
    expect(names(areasOf([pt('A', 0), pt('B', 60_000)], 60_000))).toEqual(['A→B 0-60000']);
  });

  it('without the track length the last area is left out', () => {
    expect(names(areasOf([pt('A', 20_000)], null))).toEqual(['Início→A 0-20000']);
  });
});

describe('how an item reads', () => {
  const asset = { points: [pt('A', 20_000)], duration_ms: 60_000 } as unknown as MediaAsset;

  it('names the start and the end of the track', () => {
    expect(describeItem(asset, 0, 20_000)).toBe('área Início → A');
    expect(describeItem(asset, 20_000, 60_000)).toBe('área A → Fim');
    expect(describeItem(asset, 20_000, null)).toBe('a partir de A');
    expect(describeItem(asset, null, null)).toBe('música inteira');
  });
});
