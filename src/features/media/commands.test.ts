import { describe, expect, it } from 'vitest';
import * as cmd from './commands';
import type { PlaybackRow } from './timeline';

const row = (channel: PlaybackRow['channel'], over: Partial<PlaybackRow> = {}): PlaybackRow => ({
  channel,
  asset_id: null,
  status: 'idle',
  token: null,
  started_at: null,
  offset_ms: 0,
  loop: channel !== 'video',
  volume: 1,
  fade_in_ms: 0,
  fade_out_ms: 0,
  transition: 'crossfade',
  start_with: null,
  stop_audio: false,
  rev: 0,
  updated_at: '',
  ...over,
});

const ctx: cmd.CommandContext = {
  now: 100_000,
  durationOf: () => 60_000,
  newToken: () => 'tok',
  lead: 600,
};

const playing = (channel: PlaybackRow['channel'], startedAt = 90_000) =>
  row(channel, { asset_id: channel, status: 'playing', started_at: startedAt, token: 't' });

describe('music and ambience never play together', () => {
  it('starting a music stops the ambience', () => {
    const rows = { music: row('music', { status: 'preparing' }), ambience: playing('ambience') };
    const c = cmd.startMusic(rows, ctx);
    expect(c.music).toMatchObject({ status: 'playing', started_at: 100_600, offset_ms: 0 });
    expect(c.ambience).toMatchObject({ status: 'idle' });
  });

  it('starting an ambience stops the music', () => {
    const c = cmd.playAmbience({ music: playing('music'), ambience: row('ambience') }, ctx, 'a1');
    expect(c.ambience).toMatchObject({ status: 'playing', asset_id: 'a1' });
    expect(c.music).toMatchObject({ status: 'idle' });
  });

  it('leaves an idle ambience alone', () => {
    const c = cmd.startMusic(
      { music: row('music', { status: 'preparing' }), ambience: row('ambience') },
      ctx,
    );
    expect(c.ambience).toBeUndefined();
  });
});

describe('cutscenes', () => {
  it('pause the music at its current position', () => {
    const rows = { music: playing('music'), video: row('video', { status: 'preparing' }) };
    const c = cmd.startVideo(rows, ctx);
    expect(c.video).toMatchObject({ status: 'playing', started_at: 100_600 });
    expect(c.music).toEqual({ status: 'paused', offset_ms: 10_000 });
  });

  it('can bring a music that starts on the same instant and stops the ambience', () => {
    const rows = {
      music: playing('music'),
      video: row('video'),
      ambience: playing('ambience'),
    };
    const prepared = cmd.prepareVideo(rows, ctx, 'v1', 'm2');
    expect(prepared.video).toMatchObject({ status: 'preparing', asset_id: 'v1' });
    expect(prepared.music).toMatchObject({
      status: 'preparing',
      asset_id: 'm2',
      start_with: 'video',
    });

    const after = {
      ...rows,
      video: { ...rows.video, ...prepared.video },
      music: { ...rows.music, ...prepared.music },
    };
    expect(cmd.musicWaitsForVideo(after)).toBe(true);
    // Starting either channel starts both, together.
    for (const c of [cmd.startVideo(after, ctx), cmd.startMusic(after, ctx)]) {
      expect(c.video).toMatchObject({ status: 'playing', started_at: 100_600 });
      expect(c.music).toMatchObject({ status: 'playing', started_at: 100_600, offset_ms: 0 });
      expect(c.ambience).toMatchObject({ status: 'idle' });
    }
  });

  it('do not pause their own music, and leave it playing when they end', () => {
    const rows = {
      music: playing('music', 100_600),
      video: playing('video', 100_600),
    };
    rows.music.start_with = 'video';
    expect(cmd.musicLinkedToVideo(rows)).toBe(true);
    expect(
      cmd.startVideo({ ...rows, video: { ...rows.video, status: 'paused' } }, ctx).music,
    ).toBeUndefined();
    const stopped = cmd.stop(rows, 'video');
    expect(stopped.video).toMatchObject({ status: 'idle' });
    expect(stopped.music).toEqual({ start_with: null }); // carries on as an ordinary music
  });

  it('can stop the music and the ambience instead of pausing ("Parar música")', () => {
    const rows = {
      music: playing('music'),
      ambience: playing('ambience'),
      video: row('video'),
    };
    const prepared = cmd.prepareVideo(rows, ctx, 'v1', null, true);
    expect(prepared.video).toMatchObject({ stop_audio: true });
    const c = cmd.startVideo({ ...rows, video: { ...rows.video, ...prepared.video } }, ctx);
    expect(c.music).toMatchObject({ status: 'idle', start_with: null });
    expect(c.ambience).toMatchObject({ status: 'idle' });
    // A paused music is stopped too; without the option, the ambience is left alone.
    const paused = { ...rows, music: { ...rows.music, status: 'paused' as const } };
    const c2 = cmd.startVideo({ ...paused, video: { ...rows.video, ...prepared.video } }, ctx);
    expect(c2.music).toMatchObject({ status: 'idle' });
    const plain = cmd.prepareVideo(rows, ctx, 'v1', null);
    expect(
      cmd.startVideo({ ...rows, video: { ...rows.video, ...plain.video } }, ctx).ambience,
    ).toBeUndefined();
  });

  it('cancel a music that was waiting for them', () => {
    const rows = {
      music: row('music', { status: 'preparing', start_with: 'video' }),
      video: row('video', { status: 'preparing' }),
    };
    expect(cmd.stop(rows, 'video').music).toMatchObject({ status: 'idle', start_with: null });
  });

  it('detect their end', () => {
    expect(cmd.videoEnded({ video: playing('video', 100_000 - 60_001) }, ctx)).toBe(true);
    expect(cmd.videoEnded({ video: playing('video') }, ctx)).toBe(false);
  });
});

describe('transitions', () => {
  it('"fade out, then in" delays the new music by the fade-out', () => {
    const rows = {
      music: row('music', { status: 'preparing', transition: 'sequence', fade_out_ms: 2000 }),
    };
    expect(cmd.startMusic(rows, { ...ctx, musicAudible: true }).music?.started_at).toBe(102_600);
    expect(cmd.startMusic(rows, { ...ctx, musicAudible: false }).music?.started_at).toBe(100_600);
  });

  it('resuming continues from the paused position', () => {
    const rows = { music: row('music', { status: 'paused', offset_ms: 5000 }) };
    expect(cmd.startMusic(rows, ctx).music).toMatchObject({ offset_ms: 5000 });
  });
});
