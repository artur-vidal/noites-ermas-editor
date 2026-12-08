import { describe, expect, it } from 'vitest';
import { detectVideoCodec, mobileWarning } from './videoFormat';

/** Minimal bytes with an "stsd" box whose first entry has the given type. */
function mp4With(entry: string): Uint8Array {
  const s =
    `\0\0\0\x20ftypisom\0\0\0\0` +
    `\0\0\0\x40stsd` +
    '\0\0\0\0' +
    '\0\0\0\x01' +
    `\0\0\0\x30${entry}`;
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

describe('detectVideoCodec', () => {
  it.each([
    ['avc1', 'h264'],
    ['av01', 'av1'],
    ['hvc1', 'hevc'],
    ['vp09', 'vp9'],
  ])('MP4 %s → %s', (entry, codec) => {
    expect(detectVideoCodec(mp4With(entry))).toBe(codec);
  });

  it('reads WebM codec ids', () => {
    const b = Uint8Array.from('\x1aE\xdf\xa3....V_VP9....', (c) => c.charCodeAt(0));
    expect(detectVideoCodec(b)).toBe('vp9');
  });

  it('ignores unrelated bytes', () => {
    expect(detectVideoCodec(new Uint8Array(100))).toBe('unknown');
  });
});

describe('mobileWarning', () => {
  it('only warns for codecs phones struggle with', () => {
    expect(mobileWarning('h264')).toBeNull();
    expect(mobileWarning('unknown')).toBeNull();
    expect(mobileWarning('av1')).toMatch(/AV1.*H\.264/);
  });
});
