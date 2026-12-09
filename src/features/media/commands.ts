import { positionAt, type Channel, type PlaybackRow } from './timeline';

/**
 * GM commands as pure functions: current rows in, changed rows out. All the table rules live
 * here (and are unit-tested):
 *   - music and ambience never play together: starting one stops the other;
 *   - a cutscene pauses the music — unless that music was chosen to start with it, or the
 *     cutscene is set to stop the music and the ambience instead;
 *   - music chosen to start with a cutscene waits for both to load, starts on the same instant
 *     and keeps going after the cutscene ends, as an ordinary music.
 */

export type Rows = Partial<Record<Channel, PlaybackRow>>;
export type Changes = Partial<Record<Channel, Partial<PlaybackRow>>>;

export interface CommandContext {
  /** Shared (server) clock, ms. */
  now: number;
  durationOf: (assetId: string | null) => number | null;
  newToken: () => string;
  /** How far ahead synchronized starts are scheduled, so every client gets them in time. */
  lead: number;
  /** A previous music is still audible while the new one loads (for "fade out, then in"). */
  musicAudible?: boolean;
}

const IDLE = { status: 'idle', started_at: null, offset_ms: 0 } as const;

const positionOf = (row: PlaybackRow, ctx: CommandContext) =>
  positionAt(row, ctx.now, ctx.durationOf(row.asset_id)).positionMs;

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

export function prepareMusic(_rows: Rows, ctx: CommandContext, assetId: string): Changes {
  return {
    music: {
      asset_id: assetId,
      status: 'preparing',
      token: ctx.newToken(),
      started_at: null,
      offset_ms: 0,
      start_with: null,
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
    music: {
      status: 'playing',
      started_at: ctx.now + ctx.lead + wait,
      offset_ms: resume ? music.offset_ms : 0,
    },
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
  if (!resume && musicWaitsForVideo(rows)) {
    Object.assign(changes, stopAmbience(rows));
    changes.music = { status: 'playing', started_at: startedAt, offset_ms: 0 };
  } else if (!resume && video.stop_audio) {
    // "Parar música": silence instead of a pause the GM would have to clear later.
    Object.assign(changes, stopAmbience(rows));
    if (music && music.status !== 'idle' && !musicLinkedToVideo(rows)) {
      changes.music = { ...IDLE, start_with: null };
    }
  } else if (music?.status === 'playing' && !musicLinkedToVideo(rows)) {
    changes.music = { status: 'paused', offset_ms: positionOf(music, ctx) };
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

export function pause(rows: Rows, ctx: CommandContext, channel: Channel): Changes {
  const row = rows[channel];
  if (!row || row.status !== 'playing') return {};
  return { [channel]: { status: 'paused', offset_ms: positionOf(row, ctx) } };
}

export function stop(rows: Rows, channel: Channel): Changes {
  const changes: Changes = { [channel]: { ...IDLE } };
  if (channel === 'music') changes.music = { ...IDLE, start_with: null };
  if (channel === 'video' && rows.music?.start_with === 'video') {
    // Not started yet → cancel it too; already playing → it simply carries on.
    changes.music =
      rows.music.status === 'preparing' ? { ...IDLE, start_with: null } : { start_with: null };
  }
  return changes;
}

/** Loop changes keep the current position (the timeline restarts from here). */
export function setLoop(rows: Rows, ctx: CommandContext, channel: Channel, loop: boolean): Changes {
  const row = rows[channel];
  if (!row) return {};
  if (row.status !== 'playing') return { [channel]: { loop } };
  const pos = positionOf(row, ctx);
  return { [channel]: { loop, started_at: ctx.now + 200, offset_ms: pos + 200 } };
}

/** A non-looping cutscene that reached its end. */
export function videoEnded(rows: Rows, ctx: CommandContext): boolean {
  const v = rows.video;
  if (!v || v.status !== 'playing') return false;
  return positionAt(v, ctx.now, ctx.durationOf(v.asset_id)).ended;
}
