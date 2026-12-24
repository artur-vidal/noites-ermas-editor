import { describe, expect, it } from 'vitest';
import * as cmd from './commands';
import { nextItem, positionAt, type PlaybackRow, type QueueItem } from './timeline';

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
  from_ms: null,
  to_ms: null,
  loop_mode: 'queue',
  queue: [],
  queue_current: null,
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

  it('stop the music and the ambience by default, or pause both on request', () => {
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
    // A paused music is stopped too.
    const paused = { ...rows, music: { ...rows.music, status: 'paused' as const } };
    const c2 = cmd.startVideo({ ...paused, video: { ...rows.video, ...prepared.video } }, ctx);
    expect(c2.music).toMatchObject({ status: 'idle' });
    // "Pausar música e ambiente": both keep their position, and the ambience can resume.
    const plain = cmd.prepareVideo(rows, ctx, 'v1', null, false);
    const c3 = cmd.startVideo({ ...rows, video: { ...rows.video, ...plain.video } }, ctx);
    expect(c3.music).toEqual({ status: 'paused', offset_ms: 10_000 });
    expect(c3.ambience).toEqual({ status: 'paused', offset_ms: 10_000 });
    const resumed = cmd.resumeAmbience(
      { ambience: { ...rows.ambience, ...c3.ambience }, music: row('music') },
      ctx,
    );
    expect(resumed.ambience).toEqual({ status: 'playing', started_at: 100_300 });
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

describe('items: a point or an area of a track', () => {
  it('a prepared item starts where it begins', () => {
    const prepared = cmd.prepareMusic({}, ctx, 'm1', { from_ms: 12_000, to_ms: 20_000 });
    expect(prepared.music).toMatchObject({
      status: 'preparing',
      offset_ms: 12_000,
      from_ms: 12_000,
      to_ms: 20_000,
    });
    const rows = { music: row('music', prepared.music) };
    expect(cmd.startMusic(rows, ctx).music).toMatchObject({ offset_ms: 12_000 });
  });

  it('music never starts by itself: preparing waits for the GM', () => {
    const prepared = cmd.prepareMusic({}, ctx, 'm1');
    expect(prepared.music).toMatchObject({ status: 'preparing', started_at: null });
  });
});

describe('jumping to a position', () => {
  it('playing: everyone restarts there, a moment ahead', () => {
    const rows = { music: playing('music') };
    expect(cmd.seekMusic(rows, ctx, 42_000).music).toEqual({
      started_at: ctx.now + ctx.lead,
      offset_ms: 42_000,
    });
  });

  it('paused: it carries on from there later', () => {
    const rows = { music: row('music', { status: 'paused', offset_ms: 5_000, asset_id: 'm' }) };
    expect(cmd.seekMusic(rows, ctx, 30_000).music).toEqual({ offset_ms: 30_000 });
  });

  it('stays inside the item, and never right at its end', () => {
    const area = { ...playing('music'), from_ms: 10_000, to_ms: 20_000 };
    expect(cmd.seekMusic({ music: area }, ctx, 2_000).music?.offset_ms).toBe(10_000);
    expect(cmd.seekMusic({ music: area }, ctx, 25_000).music?.offset_ms).toBe(
      20_000 - cmd.SEEK_END_MARGIN_MS,
    );
    expect(cmd.seekMusic({ music: playing('music') }, ctx, 90_000).music?.offset_ms).toBe(
      60_000 - cmd.SEEK_END_MARGIN_MS,
    );
  });

  it('does nothing while loading or stopped', () => {
    expect(cmd.seekMusic({ music: row('music', { status: 'preparing' }) }, ctx, 1_000)).toEqual({});
    expect(cmd.seekMusic({ music: row('music') }, ctx, 1_000)).toEqual({});
  });
});

const nextOf = (m: PlaybackRow) => nextItem(m)?.id ?? null;

describe('"Cancelar" while a new music loads', () => {
  const on = row('music', {
    asset_id: 'old',
    status: 'playing',
    token: 'old-t',
    started_at: 40_000,
    offset_ms: 1_000,
    loop: false,
    loop_mode: 'off',
  });

  it('brings back the music that was on, exactly as it was (no cut anywhere)', () => {
    const loading = { ...on, ...cmd.prepareMusic({ music: on }, ctx, 'new').music };
    expect(cmd.cancelPrepare({ music: loading }, ctx, on).music).toMatchObject({
      asset_id: 'old',
      status: 'playing',
      token: 'old-t',
      started_at: 40_000,
      offset_ms: 1_000,
      loop: false,
    });
  });

  it('a paused music comes back paused; nothing on before: back to idle', () => {
    const paused = { ...on, status: 'paused' as const };
    const loading = { ...paused, ...cmd.prepareMusic({ music: paused }, ctx, 'new').music };
    expect(cmd.cancelPrepare({ music: loading }, ctx, paused).music).toMatchObject({
      status: 'paused',
      asset_id: 'old',
    });
    const fromIdle = {
      ...row('music'),
      ...cmd.prepareMusic({ music: row('music') }, ctx, 'n').music,
    };
    expect(cmd.cancelPrepare({ music: fromIdle }, ctx, null).music).toMatchObject({
      status: 'idle',
    });
  });

  it('queue edits made meanwhile stay; a changed repeat re-times from where it is', () => {
    const q: QueueItem = { id: 'q', asset_id: 'z', from_ms: null, to_ms: null };
    const looping = { ...on, loop_mode: 'queue' as const, loop: true };
    const loading = {
      ...looping,
      ...cmd.prepareMusic({ music: looping }, ctx, 'new').music,
      queue: [q],
    };
    const c = cmd.cancelPrepare({ music: loading }, ctx, looping).music!;
    expect(c.queue).toBeUndefined(); // untouched
    // The 60 s track repeating from 40 s at 1 s in has wrapped: at 100 s it is 1 s in again.
    expect(c).toMatchObject({ loop: false, started_at: 100_200, offset_ms: 1_200 });
  });

  it('does nothing unless something is loading', () => {
    expect(cmd.cancelPrepare({ music: on }, ctx, on)).toEqual({});
  });
});

describe('the track start ("Início") is always where "from the start" begins', () => {
  const sctx: cmd.CommandContext = { ...ctx, startOf: (id) => (id === 'x' ? 300 : 0) };

  it('the whole track and areas from the start begin at it', () => {
    expect(cmd.prepareMusic({ music: row('music') }, sctx, 'x').music).toMatchObject({
      from_ms: 300,
      offset_ms: 300,
      to_ms: null,
    });
    expect(
      cmd.prepareMusic({ music: row('music') }, sctx, 'x', { from_ms: null, to_ms: 9_000 }).music,
    ).toMatchObject({ from_ms: 300, offset_ms: 300, to_ms: 9_000 });
    // A point keeps its own position; a track without a start plays from 0:00 as before.
    expect(
      cmd.prepareMusic({ music: row('music') }, sctx, 'x', { from_ms: 5_000, to_ms: null }).music,
    ).toMatchObject({ from_ms: 5_000 });
    expect(cmd.prepareMusic({ music: row('music') }, sctx, 'y').music).toMatchObject({
      from_ms: null,
      offset_ms: 0,
    });
  });

  it('queued items read the start when they play (a later edit counts)', () => {
    const queue: QueueItem[] = [{ id: 'q', asset_id: 'x', from_ms: null, to_ms: 9_000 }];
    const m = row('music', { status: 'playing', asset_id: 'y', started_at: 50_000, queue });
    expect(cmd.advance({ music: m }, sctx, 110_000).music).toMatchObject({
      from_ms: 300,
      offset_ms: 300,
      to_ms: 9_000,
    });
    const later = { ...sctx, startOf: () => 450 };
    expect(cmd.advance({ music: m }, later, 110_000).music).toMatchObject({ from_ms: 450 });
  });

  it('a repeating whole track loops back to the start, and jumps stay after it', () => {
    const m = {
      ...row('music'),
      ...cmd.prepareMusic({ music: row('music') }, sctx, 'x').music,
      status: 'playing' as const,
      started_at: 0,
      loop: true,
    };
    // 60 s track from 0.3 s: 59.7 s long, so at 100 s it is 40.3 s in → 40.6 s.
    expect(positionAt(m, 100_000, 60_000).positionMs).toBeCloseTo(40_600, 0);
    expect(cmd.seekMusic({ music: m }, sctx, 0).music).toMatchObject({ offset_ms: 300 });
  });
});

describe('the track end ("Fim"): nothing plays after it', () => {
  const ectx: cmd.CommandContext = {
    ...ctx,
    startOf: (id) => (id === 'x' ? 300 : 0),
    endOf: (id) => (id === 'x' ? 45_000 : null),
  };

  it('whatever plays "to the end" stops at it; longer items are cut there', () => {
    expect(cmd.prepareMusic({ music: row('music') }, ectx, 'x').music).toMatchObject({
      from_ms: 300,
      to_ms: 45_000,
    });
    expect(
      cmd.prepareMusic({ music: row('music') }, ectx, 'x', { from_ms: 20_000, to_ms: null }).music,
    ).toMatchObject({ from_ms: 20_000, to_ms: 45_000 });
    expect(
      cmd.prepareMusic({ music: row('music') }, ectx, 'x', { from_ms: 0, to_ms: 60_000 }).music,
    ).toMatchObject({ from_ms: 300, to_ms: 45_000 });
    // Nothing left between the marks: nothing plays.
    expect(
      cmd.prepareMusic({ music: row('music') }, ectx, 'x', { from_ms: 50_000, to_ms: null }),
    ).toEqual({});
  });

  it('a repeating whole track loops between Início and Fim; jumps stay inside', () => {
    const m = {
      ...row('music'),
      ...cmd.prepareMusic({ music: row('music') }, ectx, 'x').music,
      status: 'playing' as const,
      started_at: 0,
      loop: true,
    };
    // 300–45000 is 44.7 s long: at 50 s it's 5.3 s into the second lap → 5.6 s.
    expect(positionAt(m, 50_000, 60_000).positionMs).toBeCloseTo(5_600, 0);
    expect(cmd.seekMusic({ music: m }, ectx, 59_000).music!.offset_ms).toBeLessThanOrEqual(45_000);
  });
});

describe('a track with points outside its Início–Fim can not play', () => {
  const bctx: cmd.CommandContext = { ...ctx, playable: (id) => id !== 'bad' };
  const q = (id: string, asset: string): QueueItem => ({
    id,
    asset_id: asset,
    from_ms: null,
    to_ms: null,
  });

  it('not from the library, the queue or "Tocar agora"', () => {
    expect(cmd.prepareMusic({ music: row('music') }, bctx, 'bad')).toEqual({});
    expect(cmd.enqueue({ music: row('music') }, bctx, q('a', 'bad'))).toEqual({});
    const idle = row('music', { queue: [q('a', 'bad'), q('b', 'ok')] });
    expect(cmd.playQueued({ music: idle }, bctx, 'a', true)).toEqual({});
    // "Tocar a fila" starts with the first item that can play.
    expect(cmd.prepareFromQueue({ music: idle }, bctx).music).toMatchObject({
      asset_id: 'ok',
      queue_current: 'b',
    });
  });

  it('the queue skips it when its turn comes', () => {
    const m = row('music', {
      asset_id: 'ok',
      status: 'playing',
      started_at: 50_000,
      token: 't',
      loop: false,
      loop_mode: 'off',
      queue: [q('a', 'ok'), q('b', 'bad'), q('c', 'ok2')],
      queue_current: 'a',
    });
    expect(cmd.advance({ music: m }, bctx, 110_000).music).toMatchObject({ queue_current: 'c' });
    // Nothing playable left: the music simply finishes.
    const onlyBad = { ...m, queue: [q('a', 'ok'), q('b', 'bad')] };
    expect(cmd.nextStartsAt({ music: onlyBad }, bctx)).toBeNull();
    expect(cmd.musicFinished({ music: { ...onlyBad, started_at: 30_000 } }, bctx)).toBe(true);
  });
});

describe('the music queue', () => {
  const item = (id: string, over: Partial<QueueItem> = {}): QueueItem => ({
    id,
    asset_id: `a-${id}`,
    from_ms: null,
    to_ms: null,
    ...over,
  });
  const music = (over: Partial<PlaybackRow> = {}) =>
    row('music', {
      asset_id: 'cur',
      status: 'playing',
      started_at: 50_000,
      token: 't',
      loop: false,
      loop_mode: 'off',
      ...over,
    });

  it('loop button: repeating the queue with nothing queued repeats the item', () => {
    const m = music({ loop: false, loop_mode: 'off' });
    const c = cmd.setLoopMode({ music: m }, ctx, 'queue').music!;
    expect(c).toMatchObject({ loop_mode: 'queue', loop: true });
    // The loop changed mid-play: the timeline restarts from the current position.
    expect(c).toMatchObject({ started_at: 100_200, offset_ms: 50_200 });
    expect(cmd.setLoopMode({ music: m }, ctx, 'one').music).toMatchObject({ loop: true });
  });

  it('a loop change while the next item waits to begin keeps its start (no jump)', () => {
    // The next area was committed ahead: it begins at 101 s, the previous one sounds till then.
    const next = music({
      queue: [item('a'), item('b')],
      queue_current: 'b',
      started_at: 101_000,
      offset_ms: 20_000,
      from_ms: 20_000,
      to_ms: 30_000,
    });
    const one = cmd.setLoopMode({ music: next }, ctx, 'one').music!;
    expect(one).toMatchObject({ loop_mode: 'one', loop: true });
    expect(one.started_at).toBeUndefined();
    expect(one.offset_ms).toBeUndefined();
    // Same for queue edits that change whether it repeats, and the plain loop toggle.
    const alone = cmd.dequeue({ music: { ...next, loop_mode: 'queue' } }, ctx, 'a').music!;
    expect(alone.loop).toBe(true);
    expect(alone.started_at).toBeUndefined();
    const amb = row('ambience', { status: 'playing', started_at: 100_100, loop: false });
    expect(cmd.setLoop({ ambience: amb }, ctx, 'ambience', true).ambience).toEqual({ loop: true });
  });

  it('"repeat this item" while the next area waits to begin repeats the one still sounding', () => {
    // A (2–6 s of the track) began at 98 s from 2 s; B was committed to begin at 102 s.
    const queue = [
      item('a', { asset_id: 'cur', from_ms: 2_000, to_ms: 6_000 }),
      item('b', { asset_id: 'cur', from_ms: 6_000, to_ms: 9_000 }),
    ];
    const heard = music({
      queue,
      queue_current: 'a',
      token: 'tA',
      started_at: 98_000,
      offset_ms: 2_000,
      from_ms: 2_000,
      to_ms: 6_000,
      loop_mode: 'queue',
    });
    const next = {
      ...heard,
      queue_current: 'b',
      token: 'tB',
      started_at: 102_000,
      offset_ms: 6_000,
      from_ms: 6_000,
      to_ms: 9_000,
    };
    const c = cmd.setLoopMode({ music: next }, ctx, 'one', heard).music!;
    // A comes back, repeating from where it is (4 s in, a moment ahead); B is called off.
    expect(c).toMatchObject({
      token: 'tA',
      queue_current: 'a',
      from_ms: 2_000,
      to_ms: 6_000,
      loop: true,
      loop_mode: 'one',
      started_at: 100_200,
      offset_ms: 4_200,
    });
    // Closer to B's start than the lead: no time to call it off; B is the one that repeats.
    const late = { ...next, started_at: ctx.now + ctx.lead - 1 };
    const l = cmd.setLoopMode({ music: late }, ctx, 'one', heard).music!;
    expect(l).toMatchObject({ loop: true, loop_mode: 'one' });
    expect(l.token).toBeUndefined(); // B stays the item
    expect(l.started_at).toBeUndefined();
    // A mode that doesn't make A repeat leaves B coming.
    const off = cmd.setLoopMode({ music: next }, ctx, 'off', heard).music!;
    expect(off.token).toBeUndefined();
    expect(off).toMatchObject({ loop_mode: 'off', loop: false });
    // Nothing waiting (B already began): the plain loop change.
    const began = { ...next, started_at: 99_000 };
    expect(cmd.setLoopMode({ music: began }, ctx, 'one', heard).music!.token).toBeUndefined();
  });

  it('queueing a track stops the current item from repeating (unless it is "one")', () => {
    const looping = music({ loop: true, loop_mode: 'queue' });
    expect(cmd.enqueue({ music: looping }, ctx, item('q1')).music).toMatchObject({
      loop: false,
      queue: [item('q1')],
    });
    const one = music({ loop: true, loop_mode: 'one' });
    const c = cmd.enqueue({ music: one }, ctx, item('q1')).music!;
    expect(c.loop).toBe(true);
    expect(c.started_at).toBeUndefined(); // nothing to re-time
  });

  it('reorders, removes and clears', () => {
    const m = music({ queue: [item('a'), item('b'), item('c')] });
    expect(
      cmd.reorderQueue({ music: m }, ctx, ['c', 'a', 'b']).music!.queue!.map((q) => q.id),
    ).toEqual(['c', 'a', 'b']);
    expect(cmd.dequeue({ music: m }, ctx, 'b').music!.queue!.map((q) => q.id)).toEqual(['a', 'c']);
    expect(cmd.clearQueue({ music: m }, ctx).music!.queue).toEqual([]);
  });

  it('the next item is due at the end of the current one, earlier with a crossfade', () => {
    // 60 s track started at 50 s → ends at 110 s.
    const m = music({ queue: [item('a')], transition: 'sequence', fade_out_ms: 3000 });
    expect(cmd.nextStartsAt({ music: m }, ctx)).toBe(110_000);
    expect(cmd.nextStartsAt({ music: { ...m, transition: 'crossfade' } }, ctx)).toBe(107_000);
    // An area ends at its own end.
    const area = { ...m, from_ms: 10_000, to_ms: 20_000, offset_ms: 10_000 };
    expect(cmd.nextStartsAt({ music: area }, ctx)).toBe(60_000);
    // Repeating items and empty queues have no next.
    expect(cmd.nextStartsAt({ music: { ...m, loop: true } }, ctx)).toBeNull();
    expect(cmd.nextStartsAt({ music: { ...m, queue: [] } }, ctx)).toBeNull();
  });

  it('advancing plays the next item; the queue stays as it is, the item playing marked', () => {
    const queue = [item('a', { from_ms: 5_000 }), item('b')];
    const m = music({ queue, from_ms: 1_000, to_ms: 9_000 });
    // A library track (outside the queue) is followed by the queue's first item.
    const c = cmd.advance({ music: m, ambience: playing('ambience') }, ctx, 110_000);
    expect(c.music).toMatchObject({
      asset_id: 'a-a',
      status: 'playing',
      started_at: 110_000,
      offset_ms: 5_000,
      from_ms: 5_000,
      to_ms: null,
      queue_current: 'a',
      loop: false,
    });
    expect(c.music!.queue).toBeUndefined(); // untouched
    expect(c.ambience).toMatchObject({ status: 'idle' });
    // Then the one after it; after the last, nothing (loop off) or the first again.
    const onA = { ...m, ...c.music };
    expect(cmd.advance({ music: onA }, ctx, 0).music).toMatchObject({ queue_current: 'b' });
    const onB = { ...m, queue_current: 'b' };
    expect(cmd.advance({ music: onB }, ctx, 0)).toEqual({});
    expect(cmd.advance({ music: { ...onB, loop_mode: 'queue' } }, ctx, 0).music).toMatchObject({
      queue_current: 'a',
      asset_id: 'a-a',
    });
  });

  it('consecutive areas of a track follow each other exactly, even with a crossfade', () => {
    // Area 10–20 s started at 50 s (ends at 60 s); the next one starts at 20 s.
    const area = music({
      asset_id: 'x',
      from_ms: 10_000,
      to_ms: 20_000,
      offset_ms: 10_000,
      transition: 'crossfade',
      fade_out_ms: 1_500,
    });
    const next = item('b', { asset_id: 'x', from_ms: 20_000, to_ms: 30_000 });
    expect(cmd.nextStartsAt({ music: { ...area, queue: [next] } }, ctx)).toBe(60_000);
    // The same with the area itself in the queue (the queue is a playlist).
    const self = item('s', { asset_id: 'x', from_ms: 10_000, to_ms: 20_000 });
    expect(
      cmd.nextStartsAt({ music: { ...area, queue: [self, next], queue_current: 's' } }, ctx),
    ).toBe(60_000);
    // Not consecutive (another part, another track): the crossfade overlaps as usual.
    const apart = { ...next, from_ms: 40_000 };
    expect(cmd.nextStartsAt({ music: { ...area, queue: [apart] } }, ctx)).toBe(58_500);
    const other = { ...next, asset_id: 'y' };
    expect(cmd.nextStartsAt({ music: { ...area, queue: [other] } }, ctx)).toBe(58_500);
  });

  it('two areas with "repeat the queue" alternate forever', () => {
    const queue = [
      item('a', { asset_id: 'x', from_ms: 10_000, to_ms: 20_000 }),
      item('b', { asset_id: 'x', from_ms: 20_000, to_ms: 30_000 }),
    ];
    let m = music({
      asset_id: 'x',
      from_ms: 10_000,
      to_ms: 20_000,
      offset_ms: 10_000,
      loop_mode: 'queue',
      queue,
      queue_current: 'a',
    });
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      const at = cmd.nextStartsAt({ music: m }, ctx)!;
      m = { ...m, ...cmd.advance({ music: m }, ctx, at).music };
      seen.push(`${m.queue_current}:${m.from_ms}-${m.to_ms}`);
      expect(m.loop).toBe(false);
      expect(m.queue).toBe(queue);
    }
    expect(seen).toEqual(['b:20000-30000', 'a:10000-20000', 'b:20000-30000', 'a:10000-20000']);
  });

  it('jumping to a queued item: at once when loaded; nothing leaves the queue', () => {
    const q = [item('a'), item('b'), item('c')];
    const m = music({ queue: q, queue_current: 'a', from_ms: 1_000, to_ms: 9_000 });
    const c = cmd.playQueued({ music: m }, ctx, 'c', true).music!;
    expect(c).toMatchObject({
      asset_id: 'a-c',
      status: 'playing',
      started_at: 100_600,
      queue_current: 'c',
    });
    expect(c.queue).toBeUndefined();
    // Then, with the loop off, c was the last: nothing follows; repeating the queue, a does.
    const onC = { ...m, ...c };
    expect(cmd.nextStartsAt({ music: onC }, ctx)).toBeNull();
    expect(nextOf({ ...onC, loop_mode: 'queue' })).toBe('a');
  });

  it('jumping to a track nobody has loaded yet prepares it first', () => {
    const m = music({ queue: [item('a'), item('b', { from_ms: 3_000 })] });
    expect(cmd.playQueued({ music: m }, ctx, 'b', false).music).toMatchObject({
      asset_id: 'a-b',
      status: 'preparing',
      offset_ms: 3_000,
      queue_current: 'b',
    });
    // Nothing playing: prepared too, even if loaded; unknown ids do nothing.
    const idle = music({ status: 'idle', queue: [item('a')] });
    expect(cmd.playQueued({ music: idle }, ctx, 'a', true).music).toMatchObject({
      status: 'preparing',
      queue_current: 'a',
    });
    expect(cmd.playQueued({ music: m }, ctx, 'zzz', true)).toEqual({});
  });

  it('a track from the library plays outside the queue', () => {
    const m = music({ queue: [item('a')], queue_current: 'a', loop_mode: 'queue', loop: true });
    expect(cmd.prepareMusic({ music: m }, ctx, 'lib').music).toMatchObject({
      queue_current: null,
      loop: false, // the queue follows it
    });
  });

  it('taking the item playing out of the queue leaves it playing, outside the queue', () => {
    const m = music({ queue: [item('a'), item('b')], queue_current: 'a' });
    expect(cmd.dequeue({ music: m }, ctx, 'a').music).toMatchObject({
      queue: [item('b')],
      queue_current: null,
    });
    expect(cmd.dequeue({ music: m }, ctx, 'b').music).toMatchObject({ queue_current: 'a' });
    expect(cmd.clearQueue({ music: m }, ctx).music).toMatchObject({ queue_current: null });
  });

  it('"Próxima" starts the next item right away; nothing queued, nothing happens', () => {
    const m = music({ queue: [item('a')] });
    expect(cmd.skipToNext({ music: m }, ctx).music).toMatchObject({ started_at: 100_600 });
    expect(cmd.skipToNext({ music: music() }, ctx)).toEqual({});
  });

  it('with nothing playing, the queue starts by preparing its first item', () => {
    const idle = music({ status: 'idle', queue: [item('a', { to_ms: 9_000 }), item('b')] });
    expect(cmd.prepareFromQueue({ music: idle }, ctx).music).toMatchObject({
      asset_id: 'a-a',
      status: 'preparing',
      to_ms: 9_000,
      queue_current: 'a',
    });
  });

  it('stopping leaves the queue but no item marked', () => {
    const m = music({ queue: [item('a')], queue_current: 'a' });
    expect(cmd.stop({ music: m }, 'music').music).toMatchObject({
      status: 'idle',
      queue_current: null,
    });
  });

  it('music that finished with an empty queue is done', () => {
    expect(cmd.musicFinished({ music: music({ started_at: 30_000 }) }, ctx)).toBe(true);
    expect(cmd.musicFinished({ music: music() }, ctx)).toBe(false);
    expect(
      cmd.musicFinished({ music: music({ started_at: 30_000, queue: [item('a')] }) }, ctx),
    ).toBe(false);
    // The last item of the queue, with the loop off: done too.
    const last = music({ started_at: 30_000, queue: [item('a')], queue_current: 'a' });
    expect(cmd.musicFinished({ music: last }, ctx)).toBe(true);
  });
});
