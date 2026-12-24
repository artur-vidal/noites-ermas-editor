import { describe, expect, it } from 'vitest';
import type { MediaAsset } from './controller';
import { areasOf, describeItem, mediaContentType } from './mediaFormat';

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

describe('the type an upload is stored with', () => {
  it('keeps a type the bucket accepts for the kind', () => {
    expect(mediaContentType({ name: 'a.mp3', type: 'audio/mpeg' }, 'music')).toBe('audio/mpeg');
    expect(mediaContentType({ name: 'a.wav', type: 'audio/x-wav' }, 'sfx')).toBe('audio/x-wav');
    expect(mediaContentType({ name: 'c.mp4', type: 'video/mp4' }, 'video')).toBe('video/mp4');
  });

  it('falls back to the extension when the system names it otherwise', () => {
    expect(mediaContentType({ name: 'a.ogg', type: 'application/ogg' }, 'music')).toBe('audio/ogg');
    expect(mediaContentType({ name: 'a.OPUS', type: '' }, 'ambience')).toBe('audio/ogg');
    expect(mediaContentType({ name: 'a.webm', type: 'video/webm' }, 'music')).toBe('audio/webm');
    expect(mediaContentType({ name: 'a.m4a', type: 'audio/x-m4a' }, 'music')).toBe('audio/mp4');
  });

  it('refuses what the app does not take', () => {
    expect(mediaContentType({ name: 'a.flac', type: 'audio/flac' }, 'music')).toBeNull();
    expect(mediaContentType({ name: 'a.mp3', type: 'audio/mpeg' }, 'video')).toBeNull();
  });
});
