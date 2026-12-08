/**
 * Which video codec a file uses, read from its bytes (the browser's File.type only says
 * "video/mp4"). AV1, HEVC and VP9 have no hardware decoder on many phones, so they stutter there.
 */
export type VideoCodec = 'h264' | 'hevc' | 'av1' | 'vp9' | 'vp8' | 'unknown';

const MP4_ENTRIES: Record<string, VideoCodec> = {
  avc1: 'h264',
  avc3: 'h264',
  hvc1: 'hevc',
  hev1: 'hevc',
  av01: 'av1',
  vp09: 'vp9',
  vp08: 'vp8',
};

const WEBM_IDS: [string, VideoCodec][] = [
  ['V_MPEG4/ISO/AVC', 'h264'],
  ['V_AV1', 'av1'],
  ['V_VP9', 'vp9'],
  ['V_VP8', 'vp8'],
];

const ascii = (b: Uint8Array, at: number, n: number) =>
  String.fromCharCode(...b.subarray(at, at + n));

export function detectVideoCodec(bytes: Uint8Array): VideoCodec {
  // MP4: the sample description box ("stsd") names the codec of each track.
  for (let i = 4; i + 20 <= bytes.length; i++) {
    if (bytes[i] !== 0x73 || ascii(bytes, i, 4) !== 'stsd') continue; // 's'
    const codec = MP4_ENTRIES[ascii(bytes, i + 16, 4)];
    if (codec) return codec;
  }
  // WebM/Matroska: codec IDs are plain text in the header.
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 64 * 1024));
  for (const [id, codec] of WEBM_IDS) if (head.includes(id)) return codec;
  return 'unknown';
}

/** Warning for the GM when a cutscene is likely to stutter on phones, or null if it's fine. */
export function mobileWarning(codec: VideoCodec): string | null {
  if (codec === 'h264' || codec === 'unknown') return null;
  const name = { hevc: 'HEVC/H.265', av1: 'AV1', vp9: 'VP9', vp8: 'VP8' }[codec];
  return `está em ${name}, que trava em muitos celulares. Prefira MP4 com H.264 (e áudio AAC).`;
}
