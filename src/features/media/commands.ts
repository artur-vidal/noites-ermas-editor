import {
  itemEndsAt,
  itemRange,
  musicLoops,
  nextItem,
  positionAt,
  type Channel,
  type LoopMode,
  type PlaybackRow,
  type QueueItem,
} from './timeline';

/**
 * GM commands as pure functions: current rows in, changed rows out. All the table rules live
 * here (and are unit-tested):
 *   - music and ambience never play together: starting one stops the other;
 *   - a cutscene stops the music and the ambience — or pauses them, when the GM asks for
 *     that — unless the music was chosen to start with it;
 *   - music and cutscenes never start by themselves: everyone loads, then the GM starts;
 *   - the music queue is a playlist: items stay in it after they play, and the one playing
 *     is marked (`queue_current`). It advances by itself at the end of each item (preloaded
 *     by everyone); the loop button decides whether an item repeats, the queue starts over,
 *     or nothing does.
 *   - music chosen to start with a cutscene waits for both to load, starts on the same instant
 *     and keeps going after the cutscene ends, as an ordinary music.
 */

export type Rows = Partial<Record<Channel, PlaybackRow>>;
export type Changes = Partial<Record<Channel, Partial<PlaybackRow>>>;

export interface CommandContext {
  /** Shared (server) clock, ms. */
  now: number;
  durationOf: (assetId: string | null) => number | null;
  /** A track's "Início" (ms): items that play from the start begin there. Default 0. */
  startOf?: (assetId: string | null) => number;
  /** A track's "Fim" (ms), null for its own end: nothing plays after it. */
  endOf?: (assetId: string | null) => number | null;
  /** False while a track can't play (points outside its Início–Fim). Default: all can. */
  playable?: (assetId: string) => boolean;
  newToken: () => string;
  /** How far ahead synchronized starts are scheduled, so every client gets them in time. */
  lead: number;
  /** A previous music is still audible while the new one loads (for "fade out, then in"). */
  musicAudible?: boolean;
}

const IDLE = { status: 'idle', started_at: null, offset_ms: 0 } as const;

const positionOf = (row: PlaybackRow, ctx: CommandContext) =>
  positionAt(row, ctx.now, ctx.durationOf(row.asset_id)).positionMs;

/**
 * A playing item's timeline re-anchored at the current position, a moment ahead (a loop
 * change mid-play: a wrapped position would otherwise read as "ended"). An item that hasn't
 * begun yet — the next queue item, committed ahead of its start while the previous one still
 * sounds — keeps its start: its timeline is not running, so there is nothing to re-anchor,
 * and re-anchoring it would cut the item still sounding and skip into the new one.
 */
function reanchored(row: PlaybackRow, ctx: CommandContext): Partial<PlaybackRow> {
  if (row.status !== 'playing' || row.started_at === null || row.started_at > ctx.now) return {};
  return { started_at: ctx.now + 200, offset_ms: positionOf(row, ctx) + 200 };
}

/** Music chosen to start with the cutscene and still waiting for it. */
export const musicWaitsForVideo = (rows: Rows) =>
  rows.music?.start_with === 'video' &&
  rows.music.status === 'preparing' &&
  rows.video?.status === 'preparing';

/** Music currently tied to the cutscene (no ducking, not paused by it). */
export const musicLinkedToVideo = (rows: Rows) =>
  rows.music?.start_with === 'video' && rows.music.status !== 'idle';

const stopAmbience = (rows: Rows): Changes =>
  rows.ambience && rows.ambience.status !== 'idle' ? { ambience: { ...IDLE } } : {};

/** Which part of a track to play: the whole track, from a point, or an area. */
export interface ItemSpec {
  from_ms: number | null;
  to_ms: number | null;
}
export const WHOLE: ItemSpec = { from_ms: null, to_ms: null };

/**
 * What an item really plays, read when it plays (so later edits count for queued items too):
 * "from the start" (null) begins at the track's Início, "to the end" (null) stops at its Fim,
 * and nothing reaches before the one or after the other. Null: nothing left to play.
 */
function resolveItem(ctx: CommandContext, assetId: string, item: ItemSpec): ItemSpec | null {
  const start = ctx.startOf?.(assetId) ?? 0;
  const end = ctx.endOf?.(assetId) ?? null;
  const from = Math.max(item.from_ms ?? 0, start);
  const to = item.to_ms === null ? end : end === null ? item.to_ms : Math.min(item.to_ms, end);
  if (to !== null && to - from < 1) return null;
  return { from_ms: from >= 1 ? from : null, to_ms: to };
}

const playableIn = (ctx: CommandContext) => ctx.playable ?? (() => true);

/** The next queue item that can play (see timeline.nextItem). */
export const nextPlayable = (music: PlaybackRow, ctx: CommandContext) =>
  nextItem(music, playableIn(ctx));

/**
 * Everyone loads a track (or part of it); the GM starts it once all are ready. `queueId` is
 * the queue item it plays, if any (null: a track from the library, outside the queue).
 */
export function prepareMusic(
  rows: Rows,
  ctx: CommandContext,
  assetId: string,
  item: ItemSpec = WHOLE,
  queueId: string | null = null,
): Changes {
  const music = rows.music;
  const range = playableIn(ctx)(assetId) ? resolveItem(ctx, assetId, item) : null;
  if (!range) return {};
  return {
    music: {
      asset_id: assetId,
      status: 'preparing',
      token: ctx.newToken(),
      started_at: null,
      offset_ms: range.from_ms ?? 0,
      from_ms: range.from_ms,
      to_ms: range.to_ms,
      start_with: null,
      queue_current: queueId,
      ...(music && { loop: musicLoops({ ...music, queue_current: queueId }) }),
    },
  };
}

/** Cutscene, optionally with a music that starts on the same instant. */
export function prepareVideo(
  rows: Rows,
  ctx: CommandContext,
  assetId: string,
  musicAssetId: string | null,
  stopAudio = false,
): Changes {
  const changes: Changes = {
    video: {
      asset_id: assetId,
      status: 'preparing',
      token: ctx.newToken(),
      started_at: null,
      offset_ms: 0,
      stop_audio: stopAudio,
    },
  };
  if (musicAssetId) {
    changes.music = {
      ...prepareMusic(rows, ctx, musicAssetId).music,
      start_with: 'video',
    };
  } else if (musicWaitsForVideo(rows)) {
    changes.music = { ...IDLE, start_with: null }; // a previous combo that never started
  }
  return changes;
}

export function startMusic(rows: Rows, ctx: CommandContext): Changes {
  const music = rows.music;
  if (!music) return {};
  if (musicWaitsForVideo(rows)) return startVideo(rows, ctx);
  const resume = music.status === 'paused';
  const wait =
    !resume && music.transition === 'sequence' && ctx.musicAudible ? music.fade_out_ms : 0;
  return {
    // Fresh starts begin where the item begins (prepare put it in offset_ms); resumes, where
    // the pause left it.
    music: { status: 'playing', started_at: ctx.now + ctx.lead + wait, offset_ms: music.offset_ms },
    ...stopAmbience(rows),
  };
}

export function startVideo(rows: Rows, ctx: CommandContext): Changes {
  const video = rows.video;
  if (!video) return {};
  const resume = video.status === 'paused';
  const startedAt = ctx.now + ctx.lead;
  const changes: Changes = {
    video: { status: 'playing', started_at: startedAt, offset_ms: resume ? video.offset_ms : 0 },
  };
  const music = rows.music;
  const ambience = rows.ambience;
  if (!resume && musicWaitsForVideo(rows)) {
    Object.assign(changes, stopAmbience(rows));
    changes.music = { status: 'playing', started_at: startedAt, offset_ms: music!.offset_ms };
  } else if (!resume && video.stop_audio) {
    // The default: silence, instead of pauses the GM would have to clear later.
    Object.assign(changes, stopAmbience(rows));
    if (music && music.status !== 'idle' && !musicLinkedToVideo(rows)) {
      changes.music = { ...IDLE, start_with: null };
    }
  } else if (!resume) {
    // "Pausar música e ambiente": both pick up where they were when the GM resumes them.
    if (music?.status === 'playing' && !musicLinkedToVideo(rows)) {
      changes.music = { status: 'paused', offset_ms: positionOf(music, ctx) };
    }
    if (ambience?.status === 'playing') {
      changes.ambience = { status: 'paused', offset_ms: positionOf(ambience, ctx) };
    }
  }
  return changes;
}

export function playAmbience(rows: Rows, ctx: CommandContext, assetId: string): Changes {
  const changes: Changes = {
    ambience: {
      asset_id: assetId,
      status: 'playing',
      token: ctx.newToken(),
      started_at: ctx.now + 300,
      offset_ms: 0,
    },
  };
  if (rows.music?.status === 'playing') changes.music = { ...IDLE, start_with: null };
  return changes;
}

/** A paused ambience (a cutscene paused it) carries on where it was. */
export function resumeAmbience(rows: Rows, ctx: CommandContext): Changes {
  const a = rows.ambience;
  if (!a || a.status !== 'paused') return {};
  const changes: Changes = { ambience: { status: 'playing', started_at: ctx.now + 300 } };
  if (rows.music?.status === 'playing') changes.music = { ...IDLE, start_with: null };
  return changes;
}

export function pause(rows: Rows, ctx: CommandContext, channel: Channel): Changes {
  const row = rows[channel];
  if (!row || row.status !== 'playing') return {};
  return { [channel]: { status: 'paused', offset_ms: positionOf(row, ctx) } };
}

export function stop(rows: Rows, channel: Channel): Changes {
  const changes: Changes = { [channel]: { ...IDLE } };
  if (channel === 'music') changes.music = { ...IDLE, start_with: null, queue_current: null };
  if (channel === 'video' && rows.music?.start_with === 'video') {
    // Not started yet → cancel it too; already playing → it simply carries on.
    changes.music =
      rows.music.status === 'preparing' ? { ...IDLE, start_with: null } : { start_with: null };
  }
  return changes;
}

/**
 * "Cancelar" while a new music loads: the loading stops and the music that was on (`before`,
 * still sounding everywhere) is back as it was — same item, same timeline, so no client hears
 * a cut. Nothing was on: the channel simply goes back to idle. Queue edits made meanwhile stay.
 */
export function cancelPrepare(
  rows: Rows,
  ctx: CommandContext,
  before: PlaybackRow | null,
): Changes {
  const music = rows.music;
  if (!music || music.status !== 'preparing') return {};
  if (!before || (before.status !== 'playing' && before.status !== 'paused')) {
    return stop(rows, 'music');
  }
  const queue_current = music.queue.some((q) => q.id === before.queue_current)
    ? before.queue_current
    : null;
  const loop = musicLoops({ ...music, queue_current });
  const restored: Partial<PlaybackRow> = {
    asset_id: before.asset_id,
    status: before.status,
    token: before.token,
    started_at: before.started_at,
    offset_ms: before.offset_ms,
    from_ms: before.from_ms,
    to_ms: before.to_ms,
    start_with: before.start_with,
    queue_current,
    loop,
  };
  // The queue changed meanwhile and the item now repeats (or stops repeating).
  if (loop !== before.loop) Object.assign(restored, reanchored(before, ctx));
  return { music: restored };
}

/** A jump never lands this close to the item's end (it would end at once). */
export const SEEK_END_MARGIN_MS = 500;

/**
 * The music jumps to `positionMs` for everyone (clamped to the item: an area stays an area).
 * Playing: it restarts there a moment ahead, so every client gets the change in time; paused:
 * it will carry on from there.
 */
export function seekMusic(rows: Rows, ctx: CommandContext, positionMs: number): Changes {
  const music = rows.music;
  if (!music || (music.status !== 'playing' && music.status !== 'paused')) return {};
  const { start, end } = itemRange(music, ctx.durationOf(music.asset_id));
  const last = end === null ? Infinity : Math.max(start, end - SEEK_END_MARGIN_MS);
  const to = Math.round(Math.min(last, Math.max(start, positionMs)));
  if (music.status === 'paused') return { music: { offset_ms: to } };
  return { music: { started_at: ctx.now + ctx.lead, offset_ms: to } };
}

/** Loop changes keep the current position (the timeline restarts from here). */
export function setLoop(rows: Rows, ctx: CommandContext, channel: Channel, loop: boolean): Changes {
  const row = rows[channel];
  if (!row) return {};
  return { [channel]: { loop, ...reanchored(row, ctx) } };
}

// ---------------------------------------------------------------------------
// Music queue and loop button
// ---------------------------------------------------------------------------

/**
 * New queue and/or loop mode for the music channel. Whether the current item repeats follows
 * from both; when that changes mid-play, the timeline restarts from the current position.
 * An item taken out of the queue while it plays keeps playing, as a track outside the queue.
 */
function musicWith(music: PlaybackRow, ctx: CommandContext, queue: QueueItem[], mode: LoopMode) {
  const queue_current = queue.some((q) => q.id === music.queue_current)
    ? music.queue_current
    : null;
  const loop = musicLoops({ queue, queue_current, loop_mode: mode });
  const changes: Partial<PlaybackRow> = { queue, queue_current, loop_mode: mode, loop };
  if (loop !== music.loop) Object.assign(changes, reanchored(music, ctx));
  return changes;
}

/**
 * The loop button. `heard` is the item still sounding while the next one, committed ahead,
 * waits to begin (the GM's screen still shows it as the one playing). When the new mode
 * makes that item repeat, it is the one that repeats: it comes back as the current item and
 * the next one is called off — as long as the next one is at least `ctx.lead` away, so every
 * client gets the change before it would have begun. Closer than that, the mode applies to
 * the next item, as it would after it began.
 */
export function setLoopMode(
  rows: Rows,
  ctx: CommandContext,
  mode: LoopMode,
  heard: PlaybackRow | null = null,
): Changes {
  const music = rows.music;
  if (!music) return {};
  const waiting =
    music.status === 'playing' &&
    music.started_at !== null &&
    music.started_at - ctx.now >= ctx.lead;
  if (
    waiting &&
    heard &&
    heard.status === 'playing' &&
    heard.token !== music.token &&
    heard.asset_id !== null
  ) {
    const queue_current = music.queue.some((q) => q.id === heard.queue_current)
      ? heard.queue_current
      : null;
    if (musicLoops({ queue: music.queue, queue_current, loop_mode: mode })) {
      return {
        music: {
          asset_id: heard.asset_id,
          status: 'playing',
          token: heard.token,
          started_at: heard.started_at,
          offset_ms: heard.offset_ms,
          from_ms: heard.from_ms,
          to_ms: heard.to_ms,
          start_with: heard.start_with,
          queue_current,
          loop_mode: mode,
          loop: true,
          // It has begun: from now on it repeats, from where it is.
          ...reanchored(heard, ctx),
        },
      };
    }
  }
  return { music: musicWith(music, ctx, music.queue, mode) };
}

export function enqueue(rows: Rows, ctx: CommandContext, item: QueueItem): Changes {
  const music = rows.music;
  if (!music || !playableIn(ctx)(item.asset_id)) return {};
  return { music: musicWith(music, ctx, [...music.queue, item], music.loop_mode) };
}

export function dequeue(rows: Rows, ctx: CommandContext, id: string): Changes {
  const music = rows.music;
  if (!music) return {};
  const queue = music.queue.filter((q) => q.id !== id);
  return { music: musicWith(music, ctx, queue, music.loop_mode) };
}

/** The queue in a new order (drag and drop), given as item ids. Unknown ids are ignored. */
export function reorderQueue(rows: Rows, ctx: CommandContext, ids: string[]): Changes {
  const music = rows.music;
  if (!music) return {};
  const byId = new Map(music.queue.map((q) => [q.id, q]));
  const queue = ids.flatMap((id) => byId.get(id) ?? []);
  for (const q of music.queue) if (!ids.includes(q.id)) queue.push(q);
  return { music: musicWith(music, ctx, queue, music.loop_mode) };
}

export function clearQueue(rows: Rows, ctx: CommandContext): Changes {
  const music = rows.music;
  if (!music) return {};
  return { music: musicWith(music, ctx, [], music.loop_mode) };
}

/**
 * When the next queue item should start (server ms), or null when nothing is due: the current
 * item must be playing and not repeating. With a crossfade the next one starts while the
 * current fades out; otherwise right at its end.
 */
export function nextStartsAt(rows: Rows, ctx: CommandContext): number | null {
  const music = rows.music;
  const next = music && nextPlayable(music, ctx);
  if (!music || !next || musicWaitsForVideo(rows)) return null;
  const duration = ctx.durationOf(music.asset_id);
  const end = itemEndsAt(music, duration);
  if (end === null) return null;
  // The next area picks up exactly where this one stops: no overlap, it simply goes on.
  if (music.transition !== 'crossfade' || continuesItem(music, next)) return end;
  const { start, end: itemEnd } = itemRange(music, duration);
  const length = itemEnd === null ? 0 : itemEnd - start;
  return end - Math.min(music.fade_out_ms, length / 2);
}

/** `next` starts in the same track exactly where the current item ends (consecutive areas). */
export function continuesItem(
  current: Pick<PlaybackRow, 'asset_id' | 'to_ms'>,
  next: Pick<QueueItem, 'asset_id' | 'from_ms'>,
): boolean {
  return (
    current.asset_id !== null &&
    current.asset_id === next.asset_id &&
    current.to_ms !== null &&
    next.from_ms !== null &&
    Math.abs(current.to_ms - next.from_ms) < 1
  );
}

/** The queue item `item` plays from `at` (server ms); the queue itself stays as it is. */
function playItem(rows: Rows, ctx: CommandContext, item: QueueItem, at: number): Changes {
  const music = rows.music!;
  const range = playableIn(ctx)(item.asset_id) ? resolveItem(ctx, item.asset_id, item) : null;
  if (!range) return {};
  return {
    music: {
      asset_id: item.asset_id,
      status: 'playing',
      token: ctx.newToken(),
      started_at: at,
      offset_ms: range.from_ms ?? 0,
      from_ms: range.from_ms,
      to_ms: range.to_ms,
      start_with: null,
      queue_current: item.id,
      loop: musicLoops({ ...music, queue_current: item.id }),
    },
    ...stopAmbience(rows),
  };
}

/** The next queue item becomes the current one, starting at `at` (server ms). */
export function advance(rows: Rows, ctx: CommandContext, at: number): Changes {
  const music = rows.music;
  const next = music && nextPlayable(music, ctx);
  if (!music || !next) return {};
  return playItem(rows, ctx, next, at);
}

/** Nothing playing: the queue's first item is prepared (everyone loads it, then "Começar"). */
export function prepareFromQueue(rows: Rows, ctx: CommandContext): Changes {
  const first = rows.music?.queue.find((q) => playableIn(ctx)(q.asset_id));
  if (!first) return {};
  return prepareMusic(rows, ctx, first.asset_id, first, first.id);
}

/**
 * Jump to any item of the queue. When everyone already has its track (`loaded`: the track
 * playing now, or the next one, preloaded) and something is playing, it starts at once;
 * otherwise it is prepared like any other start (everyone loads, then "Começar").
 */
export function playQueued(rows: Rows, ctx: CommandContext, id: string, loaded: boolean): Changes {
  const music = rows.music;
  const item = music?.queue.find((q) => q.id === id);
  if (!music || !item) return {};
  const active = music.status === 'playing' || music.status === 'paused';
  if (!(loaded && active)) return prepareMusic(rows, ctx, item.asset_id, item, item.id);
  return playItem(rows, ctx, item, ctx.now + ctx.lead);
}

/** "Próxima": the next item starts now (everyone has it loaded already). */
export function skipToNext(rows: Rows, ctx: CommandContext): Changes {
  return advance(rows, ctx, ctx.now + ctx.lead);
}

/** Music that finished with nothing left to play (the GM then stops the channel). */
export function musicFinished(rows: Rows, ctx: CommandContext): boolean {
  const m = rows.music;
  if (!m || m.status !== 'playing' || nextPlayable(m, ctx)) return false;
  return positionAt(m, ctx.now, ctx.durationOf(m.asset_id)).ended;
}

/** A non-looping cutscene that reached its end. */
export function videoEnded(rows: Rows, ctx: CommandContext): boolean {
  const v = rows.video;
  if (!v || v.status !== 'playing') return false;
  return positionAt(v, ctx.now, ctx.durationOf(v.asset_id)).ended;
}
