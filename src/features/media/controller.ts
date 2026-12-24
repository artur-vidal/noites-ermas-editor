import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { subscribeThenLoad } from '../../lib/realtime';
import { AudioEngine, type AudioChannel } from './audioEngine';
import { ServerClock } from './clock';
import * as cmd from './commands';
import type { Placement } from './library';
import { isPlayable } from './mediaFormat';
import { decodeOffline, storedPeaks } from './peaks';
import {
  nextItem,
  positionAt,
  START_LEAD_MS,
  type Channel,
  type ClientState,
  type LoopMode,
  type PlaybackRow,
  type QueueItem,
} from './timeline';

export type MediaKind = 'music' | 'ambience' | 'sfx' | 'video';

/** A named start position in a music track; two in a row make an area. */
export interface PlaybackPoint {
  id: string;
  name: string;
  ms: number;
}

/** A folder of the music library (GM only; one level: the root holds folders and tracks). */
export interface MediaFolder {
  id: string;
  name: string;
  /** Position in the root, shared with the loose tracks. */
  sort_order: number;
}

export interface MediaAsset {
  id: string;
  kind: MediaKind;
  title: string;
  storage_path: string;
  duration_ms: number | null;
  size_bytes: number | null;
  /** Order in its library (the GM arranges it). */
  sort_order: number;
  /** Coarse waveform for the player (0–100 per bar); null until computed. */
  peaks: number[] | null;
  /** Music only: playback points, sorted by time. */
  points: PlaybackPoint[];
  /** Music only: where the track starts ("Início"); whatever plays from the start, starts here. */
  start_ms: number;
  /** Music only: where it ends ("Fim"); null: the file's end. Nothing plays after it. */
  end_ms: number | null;
  /** Music only: the folder it is in (null: the root). Its `sort_order` is within it. */
  folder_id: string | null;
}

const ASSET_COLUMNS =
  'id, kind, title, storage_path, duration_ms, size_bytes, sort_order, peaks, points, start_ms, end_ms, folder_id';

export interface MediaSnapshot {
  joined: boolean;
  rows: Partial<Record<Channel, PlaybackRow>>;
  /** The library has been read at least once (until then, an unknown id may just be loading). */
  assetsLoaded: boolean;
  /** GM: the music library's folders, in root order (players get none). */
  folders: MediaFolder[];
  /**
   * The music as heard now. The next queue item is committed a few seconds before it takes
   * over; until then this is still the item playing (what the player shows).
   */
  musicHeard?: PlaybackRow;
  /**
   * While a new music loads, the one that was on (it keeps sounding until the new one starts,
   * and "Cancelar" brings it back). Null when nothing was on.
   */
  musicBefore: PlaybackRow | null;
  assets: MediaAsset[];
  clients: ClientState[];
  /** Channels whose current media is still downloading on this device. */
  loading: Partial<Record<Channel, boolean>>;
  /** Cutscene to show when the video channel is active; `loaded` once it can play here. */
  video: { row: PlaybackRow; loaded: boolean; asset: MediaAsset | null } | null;
  localVolume: Record<AudioChannel, number>;
  /** GM: the volume sent with every sound effect. */
  sfxVolume: number;
  /** Sound effects playing on this device right now. */
  sfxPlaying: number;
  error: string | null;
}

const ROW_COLUMNS =
  'channel, asset_id, status, token, started_at, offset_ms, loop, volume, fade_in_ms, fade_out_ms, transition, start_with, stop_audio, from_ms, to_ms, loop_mode, queue, queue_current, rev, updated_at';
/** The GM commits the next queue item this long before it is due (everyone gets it in time). */
const ADVANCE_EARLY_MS = 2500;
const VOLUME_KEY = 'vagalumes:volume';
const SFX_VOLUME_KEY = 'vagalumes:sfx-volume';
const TICK_MS = 1000;
const TRACK_DEBOUNCE_MS = 150;
/** Music/ambience recently played stay decoded this many at a time (quick replays). */
const KEEP_RECENT = 2;

/**
 * supabase-js reuses a channel with the same topic, so a new controller must wait until the
 * previous one's channels are fully removed (React remounts, logins) before subscribing.
 */
let teardown: Promise<unknown> = Promise.resolve();

/** Whether the next queue item picks up exactly where the current one stops. */
function continuesNext(row: PlaybackRow, playable: (id: string) => boolean): boolean {
  const next = nextItem(row, playable);
  return next ? cmd.continuesItem(row, next) : false;
}

function loadSfxVolume(): number {
  try {
    const v = Number(localStorage.getItem(SFX_VOLUME_KEY));
    return localStorage.getItem(SFX_VOLUME_KEY) !== null && v >= 0 && v <= 1 ? v : 1;
  } catch {
    return 1;
  }
}

function loadVolumes(): Record<AudioChannel, number> {
  const base = { music: 1, ambience: 1, sfx: 1, video: 1 };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(VOLUME_KEY) ?? '{}') };
  } catch {
    return base;
  }
}

/**
 * Client side of the shared media session (one per browser tab).
 * Everyone: follows `playback_state`, preloads media, reports readiness, plays in sync.
 * GM: also starts playback once every joined client is ready.
 */
export class MediaController {
  readonly engine = new AudioEngine();
  readonly clock: ServerClock;
  /** What we show and play: the server rows with our unconfirmed changes on top. */
  private rows: Partial<Record<Channel, PlaybackRow>> = {};
  /** Latest rows confirmed by the server (highest `rev` wins). */
  private serverRows: Partial<Record<Channel, PlaybackRow>> = {};
  /** GM changes shown right away (optimistic) until the server confirms them. */
  private local: Partial<Record<Channel, PlaybackRow>> = {};
  /** GM changes waiting to be sent; merged while a request is in flight. */
  private outbox: Partial<Record<Channel, PlaybackRow>> = {};
  private sending = false;
  /** A previous music is still audible while the new one loads (for "fade out, then in"). */
  private musicAudible = false;
  private assets = new Map<string, MediaAsset>();
  /**
   * Decoded audio (a 4-minute track is ~90 MB once decoded). Kept for the current tracks, the
   * sound effects and the last few tracks played; the rest is dropped (see evictBuffers).
   */
  private buffers = new Map<string, Promise<AudioBuffer>>();
  /** Music/ambience assets most recently played, newest last. */
  private recent: string[] = [];
  private videoUrls = new Map<string, Promise<string>>();
  /** Object URLs of downloaded cutscenes, once ready (so they can be revoked). */
  private videoBlobs = new Map<string, string>();
  private videoEl: HTMLVideoElement | null = null;
  /** Asset currently loaded (and decodable) in the video element. */
  private videoLoaded: string | null = null;
  private ready: Partial<Record<Channel, string | null>> = {};
  private loading: Partial<Record<Channel, boolean>> = {};
  private clients: ClientState[] = [];
  private joined = false;
  private refreshing = false;
  private generation = 0;
  private trackTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTracked = '';
  private error: string | null = null;
  private localVolume = loadVolumes();
  private sfxVolume = loadSfxVolume();
  /** Bumped by "Parar efeitos": an effect still downloading when it came won't play after it. */
  private sfxGen = 0;
  private assetsLoaded = false;
  private folders: MediaFolder[] = [];
  /** While a new music loads: the music that was on (see MediaSnapshot.musicBefore). */
  private musicBefore: PlaybackRow | null = null;
  /** The music item still heard while the next one is scheduled to take over. */
  private heardMusic: PlaybackRow | null = null;
  private heardTimer: ReturnType<typeof setTimeout> | null = null;
  /** Token of the music item the GM already advanced the queue from (once per item). */
  private advancedFrom: string | null = null;
  /** Waveforms being computed (GM), per asset. */
  private peaking = new Map<string, Promise<void>>();
  private rowsChannel: RealtimeChannel | null = null;
  private sessionChannel: RealtimeChannel | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopLoadFallback: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private snapshot: MediaSnapshot;
  private readonly presenceKey: string;

  constructor(
    private readonly client: SupabaseClient,
    private readonly user: { id: string; username: string; isGm: boolean },
  ) {
    this.clock = new ServerClock(client);
    this.presenceKey = `${user.id}:${Math.random().toString(36).slice(2, 8)}`;
    for (const [ch, v] of Object.entries(this.localVolume)) {
      this.engine.setLocalVolume(ch as AudioChannel, v);
    }
    this.engine.onSfxCount = () => this.emit();
    this.snapshot = this.buildSnapshot();
  }

  // ----- store -----

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.snapshot;

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    for (const l of this.listeners) l();
  }

  private buildSnapshot(): MediaSnapshot {
    const v = this.rows.video;
    const videoActive = v && (v.status === 'playing' || v.status === 'paused') && v.asset_id;
    return {
      joined: this.joined,
      rows: { ...this.rows },
      assetsLoaded: this.assetsLoaded,
      folders: [...this.folders].sort(
        (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR'),
      ),
      musicHeard: this.heardMusic ?? this.rows.music,
      musicBefore: this.musicBefore,
      assets: [...this.assets.values()].sort(
        (a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, 'pt-BR'),
      ),
      clients: this.clients,
      loading: { ...this.loading },
      video: videoActive
        ? {
            row: v,
            loaded: this.videoLoaded === v.asset_id,
            asset: this.assets.get(v.asset_id!) ?? null,
          }
        : null,
      localVolume: { ...this.localVolume },
      sfxVolume: this.sfxVolume,
      sfxPlaying: this.engine.sfxPlaying,
      error: this.error,
    };
  }

  // ----- lifecycle -----

  async start(): Promise<void> {
    // Only the most recent start() may continue (React can start/dispose/start in a row).
    const generation = ++this.generation;
    await teardown;
    if (generation !== this.generation) return;
    // The GM schedules playback on the shared clock: have an estimate before the first click.
    if (this.user.isGm) void this.clock.sync();
    this.rowsChannel = this.client
      .channel('playback')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'playback_state' }, (p) => {
        const row = p.new as PlaybackRow;
        if (row?.channel && this.receive(row)) void this.apply();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'media_assets' }, () => {
        void this.loadAssets();
      })
      // Only the GM can read folders (RLS): players get no events from it.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'media_folders' }, () => {
        void this.loadFolders();
      });
    // Loaded once joined (and after every reconnect), not also right away.
    this.stopLoadFallback = subscribeThenLoad(this.rowsChannel, () => void this.loadAll());

    this.connectSession(generation);

    this.timer = setInterval(() => this.tick(), TICK_MS);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.engine.onResumed = () => {
      // The audio clock stood still: what was scheduled would come out late.
      this.engine.forgetSchedules();
      void this.apply();
    };
  }

  /** Back on screen (a phone woke up): the audio and the clock get ready before they're needed. */
  private onVisibility = () => {
    if (document.visibilityState !== 'visible' || !this.joined) return;
    void this.engine.wake();
    if (Object.values(this.rows).some((r) => r && r.status !== 'idle')) void this.clock.sync();
  };

  /**
   * The shared clock keeps re-syncing only while something is preparing or playing on a device
   * that follows playback (joined, or the GM). Idle, it costs no requests.
   */
  private updateClock(): void {
    const active = Object.values(this.rows).some(
      (r) => r && (r.status === 'preparing' || r.status === 'playing'),
    );
    if (active && (this.joined || this.user.isGm) && this.timer) this.clock.start();
    else this.clock.stop();
  }

  /**
   * Presence (who joined / who is ready) and sound-effect broadcasts. If the channel closes
   * (network, server limits), it reconnects by itself while this controller is alive.
   */
  private connectSession(generation: number): void {
    if (generation !== this.generation) return;
    const channel = this.client.channel('midia', {
      // Private: only logged-in users join, and only the GM broadcasts (see the realtime policies).
      config: { private: true, presence: { key: this.presenceKey }, broadcast: { self: true } },
    });
    this.sessionChannel = channel;
    this.lastTracked = '';
    channel
      .on('presence', { event: 'sync' }, () => this.onPresence())
      .on(
        'broadcast',
        { event: 'sfx' },
        ({ payload }) => void this.onSfx(payload as { assetId: string; volume?: number }),
      )
      .on('broadcast', { event: 'sfx-stop' }, () => this.onSfxStop())
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.scheduleTrack();
        } else if (
          (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') &&
          generation === this.generation &&
          this.sessionChannel === channel
        ) {
          this.sessionChannel = null;
          teardown = Promise.all([teardown, this.client.removeChannel(channel)]);
          setTimeout(() => void teardown.then(() => this.connectSession(generation)), 1000);
        }
      });
  }

  dispose(): void {
    this.generation++;
    this.clock.stop();
    this.stopLoadFallback?.();
    this.stopLoadFallback = null;
    if (this.timer) clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.engine.onResumed = null;
    this.releaseHeard();
    this.timer = null;
    const channels = [this.rowsChannel, this.sessionChannel].filter(
      (c): c is RealtimeChannel => c !== null,
    );
    this.rowsChannel = null;
    this.sessionChannel = null;
    teardown = Promise.all([teardown, ...channels.map((c) => this.client.removeChannel(c))]);
    this.engine.stop('music', 0.05);
    this.engine.stop('ambience', 0.05);
    this.releaseVideo();
    this.buffers.clear();
    this.recent = [];
    this.joined = false;
    this.ready = {};
    this.emit();
  }

  private async loadAll(): Promise<void> {
    await Promise.all([this.loadAssets(), this.loadFolders()]);
    const { data, error } = await this.client.from('playback_state').select(ROW_COLUMNS);
    if (error) {
      this.error = error.message;
    } else {
      for (const r of data as PlaybackRow[]) this.receive(r);
    }
    await this.apply();
  }

  /**
   * Re-read the library now (after an upload or delete). The realtime notice usually does it,
   * but it can be missed while the live channel is still connecting.
   */
  refreshAssets(): Promise<void> {
    return this.loadAssets();
  }

  private async loadAssets(): Promise<void> {
    const { data } = await this.client.from('media_assets').select(ASSET_COLUMNS);
    const fresh = new Map(
      (data as MediaAsset[] | null)?.map((a) => [a.id, { ...a, points: a.points ?? [] }]) ?? [],
    );
    // Players only read what is on a channel; a music still sounding while the next one loads
    // (or is about to take over) keeps its entry, so its title stays and it can come back.
    for (const row of [this.musicBefore, this.heardMusic]) {
      const id = row?.asset_id;
      const known = id ? this.assets.get(id) : undefined;
      if (id && known && !fresh.has(id)) fresh.set(id, known);
    }
    this.assets = fresh;
    this.assetsLoaded = true;
    // A playback order may have arrived before its asset was known here: re-apply.
    await this.apply();
  }

  private async loadFolders(): Promise<void> {
    if (!this.user.isGm) return;
    const { data, error } = await this.client.from('media_folders').select('id, name, sort_order');
    if (error) this.error = error.message;
    else this.folders = (data ?? []) as MediaFolder[];
    this.emit();
  }

  // ----- GM: the music library's folders -----

  /** A failed write: show it and re-read what the server has. */
  private async reloadLibrary(error: { message: string }): Promise<void> {
    this.error = error.message;
    await Promise.all([this.loadAssets(), this.loadFolders()]);
  }

  /** A new folder at the top of the root. */
  async createFolder(name: string): Promise<string | null> {
    const top = Math.min(
      0,
      ...this.folders.map((f) => f.sort_order),
      ...[...this.assets.values()]
        .filter((a) => a.kind === 'music' && !a.folder_id)
        .map((a) => a.sort_order),
    );
    const folder: MediaFolder = { id: crypto.randomUUID(), name: name.trim(), sort_order: top - 1 };
    this.folders = [...this.folders, folder];
    this.emit();
    const { error } = await this.client.from('media_folders').insert(folder);
    if (error) {
      await this.reloadLibrary(error);
      return null;
    }
    return folder.id;
  }

  async renameFolder(id: string, name: string): Promise<void> {
    const clean = name.trim();
    if (!clean) return;
    this.folders = this.folders.map((f) => (f.id === id ? { ...f, name: clean } : f));
    this.emit();
    const { error } = await this.client.from('media_folders').update({ name: clean }).eq('id', id);
    if (error) await this.reloadLibrary(error);
  }

  /**
   * Deletes a folder; its tracks go back to the root, in its place (`root` is the root order
   * that results, see library.rootAfterDeleting).
   */
  async deleteFolder(id: string, root: { id: string; folder: boolean }[]): Promise<void> {
    for (const a of this.assets.values()) {
      if (a.folder_id === id) this.assets.set(a.id, { ...a, folder_id: null });
    }
    this.folders = this.folders.filter((f) => f.id !== id);
    this.applyRootOrder(root);
    this.emit();
    const moved = await this.client
      .from('media_assets')
      .update({ folder_id: null })
      .eq('folder_id', id);
    if (moved.error) return this.reloadLibrary(moved.error);
    const ordered = await this.client.rpc('reorder_media_root', { p_items: root });
    if (ordered.error) return this.reloadLibrary(ordered.error);
    const deleted = await this.client.from('media_folders').delete().eq('id', id);
    if (deleted.error) await this.reloadLibrary(deleted.error);
  }

  private applyRootOrder(root: { id: string; folder: boolean }[]): void {
    root.forEach((item, i) => {
      if (item.folder) {
        this.folders = this.folders.map((f) => (f.id === item.id ? { ...f, sort_order: i } : f));
      } else {
        const a = this.assets.get(item.id);
        if (a) this.assets.set(a.id, { ...a, sort_order: i });
      }
    });
  }

  /** A new root order: folders and loose tracks together. */
  async reorderRoot(root: { id: string; folder: boolean }[]): Promise<void> {
    this.applyRootOrder(root);
    this.emit();
    const { error } = await this.client.rpc('reorder_media_root', { p_items: root });
    if (error) await this.reloadLibrary(error);
  }

  /** A drag in the music library landed (see library.placeItem): shown at once, then saved. */
  async place(p: Placement): Promise<void> {
    const moved = p.trackId ? this.assets.get(p.trackId) : undefined;
    const folderId = p.kind === 'folder' ? p.folderId : null;
    const changesFolder = moved !== undefined && (moved.folder_id ?? null) !== folderId;
    if (moved && changesFolder) this.assets.set(moved.id, { ...moved, folder_id: folderId });
    if (p.kind === 'root') this.applyRootOrder(p.items);
    else
      p.ids.forEach((id, i) => {
        const a = this.assets.get(id);
        if (a) this.assets.set(id, { ...a, sort_order: i });
      });
    this.emit();
    if (moved && changesFolder) {
      const { error } = await this.client
        .from('media_assets')
        .update({ folder_id: folderId })
        .eq('id', moved.id);
      if (error) return this.reloadLibrary(error);
    }
    const { error } =
      p.kind === 'root'
        ? await this.client.rpc('reorder_media_root', { p_items: p.items })
        : await this.client.rpc('reorder_media', { p_ids: p.ids });
    if (error) await this.reloadLibrary(error);
  }

  /** Moves a track into a folder (null: the root), at its end. */
  async moveToFolder(assetId: string, folderId: string | null): Promise<void> {
    const a = this.assets.get(assetId);
    if (!a || a.folder_id === folderId) return;
    const siblings = [...this.assets.values()].filter(
      (x) => x.kind === 'music' && x.id !== assetId && (x.folder_id ?? null) === folderId,
    );
    const rootFolders = folderId === null ? this.folders.map((f) => f.sort_order) : [];
    const sort_order = Math.max(-1, ...siblings.map((x) => x.sort_order), ...rootFolders) + 1;
    this.assets.set(assetId, { ...a, folder_id: folderId, sort_order });
    this.emit();
    const { error } = await this.client
      .from('media_assets')
      .update({ folder_id: folderId, sort_order })
      .eq('id', assetId);
    if (error) await this.reloadLibrary(error);
  }

  /** The row points to an asset this client doesn't know yet → refresh the library once. */
  private missing(assetId: string | null): boolean {
    if (!assetId || this.assets.has(assetId)) return false;
    if (!this.refreshing) {
      this.refreshing = true;
      void this.loadAssets().finally(() => {
        this.refreshing = false;
      });
    }
    return true;
  }

  /** "Entrar na sessão": unlocks audio (needs a click) and starts following playback. */
  async join(): Promise<void> {
    this.unlockVideo(); // must run synchronously inside the click
    await this.engine.unlock();
    this.joined = true;
    void this.clock.ensure();
    this.updateClock();
    this.emit();
    this.scheduleTrack();
    await this.apply();
    // Preload sound effects so they fire instantly.
    for (const a of this.assets.values()) if (a.kind === 'sfx') void this.buffer(a);
  }

  /**
   * "Sair": this device stops following the session's sound (it stops here, the audio is
   * suspended) and no longer counts for "Começar". Joining again picks up where everyone is.
   */
  async leave(): Promise<void> {
    if (!this.joined) return;
    this.joined = false;
    this.ready = {};
    this.releaseVideo();
    this.updateClock();
    this.emit();
    this.scheduleTrack();
    await this.engine.leave();
  }

  /**
   * Presence updates are rate-limited by Realtime, so changes are coalesced into one update
   * shortly after they happen, and nothing is sent if the state didn't change.
   */
  private scheduleTrack(): void {
    if (this.trackTimer) return;
    this.trackTimer = setTimeout(() => {
      this.trackTimer = null;
      void this.track();
    }, TRACK_DEBOUNCE_MS);
  }

  private async track(): Promise<void> {
    const ch = this.sessionChannel;
    if (!ch || ch.state !== 'joined') return;
    const payload = { username: this.user.username, joined: this.joined, ready: this.ready };
    const json = JSON.stringify(payload);
    if (json === this.lastTracked) return;
    this.lastTracked = json;
    const res = await ch.track(payload);
    if (res !== 'ok') this.lastTracked = '';
  }

  private onPresence(): void {
    const state = this.sessionChannel?.presenceState<{
      username: string;
      joined: boolean;
      ready: Partial<Record<Channel, string | null>>;
    }>();
    this.clients = Object.entries(state ?? {}).map(([key, metas]) => {
      const m = metas[metas.length - 1]!;
      return { key, username: m.username, joined: m.joined, ready: m.ready ?? {} };
    });
    this.emit();
  }

  // ----- loading -----

  private async download(asset: MediaAsset): Promise<Blob> {
    const { data, error } = await this.client.storage
      .from('media')
      .createSignedUrl(asset.storage_path, 60 * 60);
    if (error || !data) throw new Error(error?.message ?? 'Sem URL');
    const res = await fetch(data.signedUrl);
    if (!res.ok) throw new Error(`Download falhou (${res.status})`);
    return res.blob();
  }

  private buffer(asset: MediaAsset): Promise<AudioBuffer> {
    let p = this.buffers.get(asset.id);
    if (!p) {
      p = this.download(asset)
        .then((b) => b.arrayBuffer())
        .then((ab) => this.engine.decode(ab));
      p.catch(() => this.buffers.delete(asset.id));
      this.buffers.set(asset.id, p);
    }
    return p;
  }

  private videoUrl(asset: MediaAsset): Promise<string> {
    let p = this.videoUrls.get(asset.id);
    if (!p) {
      const next: Promise<string> = this.download(asset).then((b) => {
        const url = URL.createObjectURL(b);
        if (this.videoUrls.get(asset.id) === next) this.videoBlobs.set(asset.id, url);
        return url;
      });
      next.catch(() => this.videoUrls.delete(asset.id));
      this.videoUrls.set(asset.id, next);
      p = next;
    }
    return p;
  }

  /** Frees downloaded cutscenes other than `keep` (a blob stays in memory until revoked). */
  private dropVideos(keep: string | null): void {
    for (const [id, url] of this.videoBlobs) {
      if (id === keep) continue;
      URL.revokeObjectURL(url);
      this.videoBlobs.delete(id);
      this.videoUrls.delete(id);
    }
  }

  /**
   * Drops decoded audio nobody needs now: keeps the current music/ambience, sound effects
   * (they must fire instantly) and the last KEEP_RECENT tracks. A track fading out keeps
   * playing: its source node holds the buffer until it stops.
   */
  private evictBuffers(): void {
    const keep = new Set(this.recent);
    for (const ch of ['music', 'ambience'] as const) {
      const id = this.rows[ch]?.asset_id;
      if (id) keep.add(id);
    }
    const music = this.rows.music;
    const next = music && nextItem(music, this.playable)?.asset_id;
    if (next) keep.add(next);
    for (const id of this.buffers.keys()) {
      if (keep.has(id) || this.assets.get(id)?.kind === 'sfx') continue;
      this.buffers.delete(id);
    }
  }

  private touchRecent(assetId: string): void {
    this.recent = [...this.recent.filter((id) => id !== assetId), assetId].slice(-KEEP_RECENT);
  }

  // ----- following playback -----

  private async apply(): Promise<void> {
    this.emit();
    if (!this.joined) return;
    // Something is about to start: the audio must be awake when it does.
    if (Object.values(this.rows).some((r) => r?.status === 'preparing')) void this.engine.wake();
    await Promise.all([this.applyAudio('music'), this.applyAudio('ambience'), this.applyVideo()]);
  }

  private async applyAudio(channel: 'music' | 'ambience'): Promise<void> {
    const row = this.rows[channel];
    if (!row) return;
    this.engine.setGmVolume(channel, row.volume);
    if (row.status !== 'idle' && this.missing(row.asset_id)) return;
    const asset = row.asset_id ? this.assets.get(row.asset_id) : undefined;
    if (!asset || row.status === 'idle') {
      this.engine.stop(channel, row.fade_out_ms / 1000);
      this.setReady(channel, null);
      this.evictBuffers();
      return;
    }
    if (row.status === 'paused') {
      this.engine.pause(channel);
      return;
    }
    this.loading[channel] = true;
    this.emit();
    try {
      const buffer = await this.buffer(asset);
      this.loading[channel] = false;
      this.setReady(channel, row.token);
      this.touchRecent(asset.id);
      this.evictBuffers();
      const latest = this.rows[channel];
      if (latest !== row) return; // changed while loading; the newer apply handles it
      if (row.status === 'playing') {
        this.engine.play(
          channel,
          // Whether the next queue item continues this one changes how its end is scheduled.
          `${asset.id}|${row.token}|${row.started_at}|${row.offset_ms}|${row.loop}|${row.from_ms}|${row.to_ms}|${continuesNext(row, this.playable)}`,
          asset.id,
          buffer,
          row,
          this.clock.now(),
        );
      }
    } catch (e) {
      this.loading[channel] = false;
      this.error = `Falha ao carregar "${asset.title}": ${(e as Error).message}`;
    }
    this.emit();
    if (channel === 'music') this.preloadNext();
  }

  /** Everyone loads the queue's next track while the current one plays: it starts seamlessly. */
  private preloadNext(): void {
    const music = this.rows.music;
    const id = music && nextItem(music, this.playable)?.asset_id;
    if (!id || this.missing(id)) return;
    const asset = this.assets.get(id);
    if (asset) void this.buffer(asset).catch(() => {});
  }

  private async applyVideo(): Promise<void> {
    const row = this.rows.video;
    if (!row) return;
    this.engine.setGmVolume('video', row.volume);
    if (row.status !== 'idle' && this.missing(row.asset_id)) return;
    const asset = row.asset_id ? this.assets.get(row.asset_id) : undefined;
    // Music chosen for this cutscene is part of it: no ducking then.
    this.engine.setDucked(
      Boolean(asset && (row.status === 'playing' || row.status === 'preparing')) &&
        !cmd.musicLinkedToVideo(this.rows),
    );
    if (!asset || row.status === 'idle') {
      this.releaseVideo();
      this.setReady('video', null);
      this.emit();
      return;
    }
    this.loading.video = true;
    this.emit();
    try {
      const url = await this.videoUrl(asset);
      if (this.rows.video?.asset_id !== asset.id) return; // changed while downloading
      await this.primeVideo(url);
      this.videoLoaded = asset.id;
      this.dropVideos(asset.id);
    } catch (e) {
      this.error = `Falha ao carregar "${asset.title}": ${(e as Error).message}`;
    } finally {
      this.loading.video = false;
    }
    // Ready even on failure: one device that can't play the video must not block everyone.
    if (this.rows.video?.token === row.token) this.setReady('video', row.token);
    this.emit();
  }

  /**
   * The one <video> used for every cutscene. Mobile browsers only let a media element play
   * with sound if it was touched during a user gesture, so it is created once and unlocked
   * in the "Entrar na sessão" click, then reused.
   */
  videoElement(): HTMLVideoElement {
    if (!this.videoEl) {
      const el = document.createElement('video');
      el.className = 'cutscene-video';
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.preload = 'auto';
      el.disablePictureInPicture = true;
      this.videoEl = el;
    }
    return this.videoEl;
  }

  private unlockVideo(): void {
    const el = this.videoElement();
    if (el.getAttribute('src')) return;
    // play() inside the gesture is what marks the element as allowed; it has nothing to play.
    void el.play()?.catch(() => {});
    el.pause();
  }

  /** Loads the cutscene into the element and waits until it can play through. */
  private primeVideo(url: string): Promise<void> {
    const el = this.videoElement();
    if (el.getAttribute('src') !== url) {
      el.src = url;
      el.load();
    }
    if (el.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let grace: ReturnType<typeof setTimeout> | undefined;
      const done = () => {
        clearTimeout(timeout);
        clearTimeout(grace);
        el.removeEventListener('canplay', onReady);
        el.removeEventListener('canplaythrough', onReady);
        el.removeEventListener('loadedmetadata', onMeta);
        el.removeEventListener('error', onError);
      };
      const onReady = () => {
        done();
        resolve();
      };
      // iOS doesn't buffer media until play() is called; the file is already in memory, so a
      // decodable header is enough there.
      const onMeta = () => {
        grace = setTimeout(onReady, 1500);
      };
      const onError = () => {
        done();
        reject(
          new Error('este aparelho não conseguiu reproduzir o vídeo (formato não suportado?)'),
        );
      };
      const timeout = setTimeout(onReady, 15_000);
      el.addEventListener('canplay', onReady);
      el.addEventListener('canplaythrough', onReady);
      el.addEventListener('loadedmetadata', onMeta);
      el.addEventListener('error', onError);
      if (el.readyState >= HTMLMediaElement.HAVE_METADATA) onMeta();
    });
  }

  private releaseVideo(): void {
    this.videoLoaded = null;
    const el = this.videoEl;
    if (el && el.getAttribute('src')) {
      el.pause();
      el.removeAttribute('src');
      el.load(); // frees the decoder
    }
    // And the downloaded file (a cutscene can be tens of MB).
    this.dropVideos(null);
  }

  private setReady(channel: Channel, token: string | null): void {
    if ((this.ready[channel] ?? null) === token) return;
    this.ready = { ...this.ready, [channel]: token };
    this.scheduleTrack();
  }

  private tick(): void {
    if (this.user.isGm) this.driveQueue();
    if (!this.joined) return;
    for (const ch of ['music', 'ambience'] as const) {
      const row = this.rows[ch];
      const asset = row?.asset_id ? this.assets.get(row.asset_id) : undefined;
      if (!row || row.status !== 'playing' || !asset) continue;
      void this.buffers.get(asset.id)?.then((buf) => {
        this.engine.correctDrift(ch, row, buf, this.clock.now());
      });
    }
  }

  // ----- GM: the queue, finished music and cutscenes -----

  /**
   * Runs on the GM's device every second (joined or not): commits the next queue item shortly
   * before it is due, stops music that finished with nothing queued, and closes a finished
   * cutscene for everyone (its music, if any, keeps going).
   */
  private driveQueue(): void {
    const ctx = this.commandContext();
    const music = this.rows.music;
    const at = cmd.nextStartsAt(this.rows, ctx);
    if (music?.token && at !== null && this.advancedFrom !== music.token) {
      // Early, but never before the current item has begun: short items would otherwise
      // chain one advance after another before any of them got to play.
      if (ctx.now >= Math.max(at - ADVANCE_EARLY_MS, music.started_at ?? 0)) {
        this.advancedFrom = music.token;
        void this.commit(cmd.advance(this.rows, ctx, Math.max(at, ctx.now + ctx.lead)));
      }
    } else if (cmd.musicFinished(this.rows, ctx)) {
      void this.stop('music');
    }
    if (cmd.videoEnded(this.rows, ctx)) void this.stop('video');
  }

  // ----- local volume -----

  setLocalVolume(channel: AudioChannel, v: number): void {
    this.localVolume = { ...this.localVolume, [channel]: v };
    try {
      localStorage.setItem(VOLUME_KEY, JSON.stringify(this.localVolume));
    } catch {
      // storage unavailable: keep it for this session only
    }
    this.engine.setLocalVolume(channel, v);
    this.emit();
  }

  // ----- sound effects -----

  private async onSfx({ assetId, volume }: { assetId: string; volume?: number }): Promise<void> {
    if (!this.joined) return;
    const gen = this.sfxGen;
    // A sound uploaded moments ago may not be in this device's library yet.
    if (!this.assets.has(assetId)) await this.loadAssets();
    const asset = this.assets.get(assetId);
    if (!asset) return;
    const buffer = await this.buffer(asset);
    if (gen === this.sfxGen) this.engine.playSfx(buffer, volume ?? 1);
  }

  /** Every effect stops (previews too), including any still downloading here. */
  private onSfxStop(): void {
    this.sfxGen++;
    this.engine.stopSfx();
  }

  // ----- GM controls (RLS: only the GM can update playback_state) -----

  // ----- optimistic state -----

  /** A server row (realtime, load or our own write's answer). False if it was stale. */
  private receive(row: PlaybackRow): boolean {
    const known = this.serverRows[row.channel];
    if (known && row.rev < known.rev) return false;
    this.serverRows[row.channel] = row;
    this.recompute();
    return true;
  }

  private recompute(): void {
    const rows: Partial<Record<Channel, PlaybackRow>> = { ...this.serverRows };
    for (const [ch, row] of Object.entries(this.local)) rows[ch as Channel] = row;
    this.trackHeard(this.rows.music, rows.music);
    this.trackBefore(this.rows.music, rows.music);
    this.rows = rows;
    this.updateClock();
    this.emit();
  }

  /**
   * A new music item scheduled to start later (the queue advances a few seconds early): the
   * one playing now stays the one shown until the new one takes over.
   */
  private trackHeard(prev: PlaybackRow | undefined, next: PlaybackRow | undefined): void {
    if (prev === next) return;
    const shown = this.heardMusic ?? prev;
    const wait =
      next?.status === 'playing' && next.started_at !== null
        ? next.started_at - this.clock.now()
        : 0;
    this.releaseHeard();
    if (wait <= 0 || !shown || shown.status !== 'playing' || shown.token === next!.token) return;
    this.heardMusic = shown;
    this.heardTimer = setTimeout(() => {
      this.releaseHeard();
      this.emit();
    }, wait);
  }

  /** Remembers the music that was on when a new one starts loading, until that one is done. */
  private trackBefore(prev: PlaybackRow | undefined, next: PlaybackRow | undefined): void {
    if (next?.status !== 'preparing') {
      this.musicBefore = null;
    } else if (prev && prev.status !== 'preparing') {
      this.musicBefore = prev.status === 'playing' || prev.status === 'paused' ? prev : null;
    }
  }

  private releaseHeard(): void {
    if (this.heardTimer) clearTimeout(this.heardTimer);
    this.heardTimer = null;
    this.heardMusic = null;
  }

  /** Apply GM changes now (everything reacts at once) and send them in the background. */
  private commit(changes: cmd.Changes): Promise<void> {
    for (const [ch, values] of Object.entries(changes) as [Channel, Partial<PlaybackRow>][]) {
      const base = this.rows[ch];
      if (!base || !values) continue;
      const next = { ...base, ...values };
      this.local[ch] = next;
      this.outbox[ch] = next;
    }
    this.recompute();
    void this.apply();
    return this.flush();
  }

  /** One request at a time, in order; changes made meanwhile go together in the next one. */
  private async flush(): Promise<void> {
    if (this.sending) return;
    const batch = Object.values(this.outbox);
    if (batch.length === 0) return;
    this.outbox = {};
    this.sending = true;
    try {
      const { data, error } = await this.client.rpc('set_playback', { p_rows: batch });
      if (error) throw new Error(error.message);
      for (const r of (data ?? []) as PlaybackRow[]) this.receive(r);
      this.error = null;
    } catch (e) {
      this.error = (e as Error).message;
    } finally {
      // Confirmed (or failed → back to the server's version), unless changed again meanwhile.
      for (const sent of batch) {
        if (this.local[sent.channel] === sent) delete this.local[sent.channel];
      }
      this.sending = false;
      this.recompute();
      void this.apply();
    }
    await this.flush();
  }

  private commandContext(): cmd.CommandContext {
    return {
      now: this.clock.now(),
      durationOf: (id) => (id ? (this.assets.get(id)?.duration_ms ?? null) : null),
      startOf: (id) => (id ? (this.assets.get(id)?.start_ms ?? 0) : 0),
      endOf: (id) => (id ? (this.assets.get(id)?.end_ms ?? null) : null),
      playable: this.playable,
      newToken: () => crypto.randomUUID(),
      lead: START_LEAD_MS,
      musicAudible: this.musicAudible,
    };
  }

  // ----- GM controls (RLS: only the GM can change playback_state) -----

  /**
   * Music: everyone loads first; the GM starts it ("Começar") once all joined clients are
   * ready. `item` picks a point or an area (default: the whole track).
   */
  async prepareMusic(assetId: string, item: cmd.ItemSpec = cmd.WHOLE): Promise<void> {
    await this.clock.ensure();
    const m = this.rows.music;
    this.musicAudible = m?.status === 'playing' || (m?.status === 'preparing' && this.musicAudible);
    return this.commit(cmd.prepareMusic(this.rows, this.commandContext(), assetId, item));
  }

  async setLoopMode(mode: LoopMode): Promise<void> {
    await this.clock.ensure();
    const changes = cmd.setLoopMode(this.rows, this.commandContext(), mode, this.heardMusic);
    // The item still sounding came back (the next one was called off): when it stops
    // repeating later, the queue must be free to advance from it again.
    if (changes.music?.token && changes.music.token !== this.rows.music?.token) {
      this.advancedFrom = null;
    }
    return this.commit(changes);
  }

  /** Adds a track (whole, from a point, or an area) to the end of the queue. */
  async enqueue(assetId: string, item: cmd.ItemSpec = cmd.WHOLE): Promise<void> {
    await this.clock.ensure();
    const entry: QueueItem = { id: crypto.randomUUID(), asset_id: assetId, ...item };
    return this.commit(cmd.enqueue(this.rows, this.commandContext(), entry));
  }

  async dequeue(id: string): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.dequeue(this.rows, this.commandContext(), id));
  }

  async reorderQueue(ids: string[]): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.reorderQueue(this.rows, this.commandContext(), ids));
  }

  async clearQueue(): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.clearQueue(this.rows, this.commandContext()));
  }

  /**
   * Jumps to an item of the queue: at once when everyone already has its track (the one
   * playing, or the next one, preloaded), otherwise it is prepared ("Começar" once loaded).
   */
  async playQueued(id: string): Promise<void> {
    await this.clock.ensure();
    const music = this.rows.music;
    const item = music?.queue.find((q) => q.id === id);
    if (!music || !item) return;
    const loaded =
      item.asset_id === music.asset_id ||
      item.asset_id === nextItem(music, this.playable)?.asset_id;
    if (music.token) this.advancedFrom = music.token;
    if (!loaded) {
      this.musicAudible =
        music.status === 'playing' || (music.status === 'preparing' && this.musicAudible);
    }
    return this.commit(cmd.playQueued(this.rows, this.commandContext(), id, loaded));
  }

  /** "Próxima": jumps to the queue's next item now. */
  async next(): Promise<void> {
    await this.clock.ensure();
    const music = this.rows.music;
    if (music?.token) this.advancedFrom = music.token;
    return this.commit(cmd.skipToNext(this.rows, this.commandContext()));
  }

  /**
   * Cutscene, optionally with a music that starts on the same instant and outlives it, or
   * stopping (instead of pausing) the music and ambience when it starts.
   */
  async prepareVideo(
    assetId: string,
    musicAssetId: string | null = null,
    stopAudio = false,
  ): Promise<void> {
    await this.clock.ensure();
    if (musicAssetId) this.musicAudible = this.rows.music?.status === 'playing';
    return this.commit(
      cmd.prepareVideo(this.rows, this.commandContext(), assetId, musicAssetId, stopAudio),
    );
  }

  /**
   * "Cancelar" while a new music loads: the music that was on comes back as it was (it never
   * stopped sounding); with nothing on before, the channel goes idle.
   */
  async cancelPrepare(): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.cancelPrepare(this.rows, this.commandContext(), this.musicBefore));
  }

  /** Start (or resume) on the shared clock, a little in the future so everyone gets it in time. */
  async startNow(channel: Channel): Promise<void> {
    await this.clock.ensure();
    const ctx = this.commandContext();
    if (channel === 'music') return this.commit(cmd.startMusic(this.rows, ctx));
    if (channel === 'video') return this.commit(cmd.startVideo(this.rows, ctx));
    return Promise.resolve();
  }

  /** Ambience doesn't wait for anyone. */
  async playAmbience(assetId: string): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.playAmbience(this.rows, this.commandContext(), assetId));
  }

  /** An ambience a cutscene paused carries on. */
  async resumeAmbience(): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.resumeAmbience(this.rows, this.commandContext()));
  }

  async pause(channel: Channel): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.pause(this.rows, this.commandContext(), channel));
  }

  stop(channel: Channel): Promise<void> {
    return this.commit(cmd.stop(this.rows, channel));
  }

  async setLoop(channel: Channel, loop: boolean): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.setLoop(this.rows, this.commandContext(), channel, loop));
  }

  /** Volume, fades and transition style of a channel. */
  setSettings(
    channel: Channel,
    values: Partial<Pick<PlaybackRow, 'volume' | 'fade_in_ms' | 'fade_out_ms' | 'transition'>>,
  ): Promise<void> {
    return this.commit({ [channel]: values });
  }

  setGmVolume(channel: Channel, volume: number): Promise<void> {
    return this.setSettings(channel, { volume });
  }

  async playSfx(assetId: string): Promise<void> {
    await this.sessionChannel?.send({
      type: 'broadcast',
      event: 'sfx',
      payload: { assetId, volume: this.sfxVolume },
    });
  }

  /** GM: every sound effect stops, for everyone (and the GM's previews). */
  async stopAllSfx(): Promise<void> {
    this.onSfxStop();
    await this.sessionChannel?.send({ type: 'broadcast', event: 'sfx-stop', payload: {} });
  }

  /** GM: the music jumps to `positionMs` for everyone. */
  async seekMusic(positionMs: number): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.seekMusic(this.rows, this.commandContext(), positionMs));
  }

  /** GM: the effect volume, sent with each effect (kept on this device). */
  setSfxVolume(v: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    try {
      localStorage.setItem(SFX_VOLUME_KEY, String(this.sfxVolume));
    } catch {
      // storage unavailable: keep it for this session only
    }
    this.emit();
  }

  /** Nothing playing: prepares the queue's first item. */
  async playQueue(): Promise<void> {
    await this.clock.ensure();
    return this.commit(cmd.prepareFromQueue(this.rows, this.commandContext()));
  }

  /** The GM hears a sound effect alone (the click unlocks audio here, joined or not). */
  async previewSfx(assetId: string): Promise<void> {
    const asset = this.assets.get(assetId);
    if (!asset) return;
    await this.engine.unlock();
    const gen = this.sfxGen;
    const buffer = await this.buffer(asset);
    if (gen === this.sfxGen) this.engine.playSfx(buffer, this.sfxVolume);
  }

  // ----- GM: library -----

  /** A library in a new order (arrows, drag and drop): shown at once, saved in one call. */
  async reorderAssets(ids: string[]): Promise<void> {
    ids.forEach((id, i) => {
      const a = this.assets.get(id);
      if (a && a.sort_order !== i) this.assets.set(id, { ...a, sort_order: i });
    });
    this.emit();
    const { error } = await this.client.rpc('reorder_media', { p_ids: ids });
    if (error) {
      this.error = error.message;
      await this.loadAssets();
    }
  }

  /** Playback points of a track, kept sorted by time. Shown at once, then saved. */
  /** A track can play unless it has points outside its Início–Fim (unknown tracks can). */
  private playable = (assetId: string): boolean => {
    const a = this.assets.get(assetId);
    return !a || isPlayable(a);
  };

  /** The track's "Fim" (null or its own end: the file's end). Nothing plays after it. */
  async setEnd(assetId: string, ms: number | null): Promise<void> {
    const a = this.assets.get(assetId);
    if (!a) return;
    const atFileEnd = ms === null || (a.duration_ms !== null && ms >= a.duration_ms - 1);
    const end_ms = atFileEnd ? null : Math.round(ms);
    if (end_ms !== null && end_ms <= a.start_ms) return;
    this.assets.set(assetId, { ...a, end_ms });
    this.emit();
    const { error } = await this.client.from('media_assets').update({ end_ms }).eq('id', assetId);
    if (error) {
      this.error = error.message;
      await this.loadAssets();
    }
  }

  /** The track's "Início": everything that plays from the start begins here. */
  async setStart(assetId: string, ms: number): Promise<void> {
    const a = this.assets.get(assetId);
    if (!a) return;
    const start_ms = Math.max(0, Math.round(ms));
    if (a.end_ms !== null && start_ms >= a.end_ms) return;
    this.assets.set(assetId, { ...a, start_ms });
    this.emit();
    const { error } = await this.client.from('media_assets').update({ start_ms }).eq('id', assetId);
    if (error) {
      this.error = error.message;
      await this.loadAssets();
    }
  }

  async setPoints(assetId: string, points: PlaybackPoint[]): Promise<void> {
    const a = this.assets.get(assetId);
    if (!a) return;
    const sorted = [...points].sort((x, y) => x.ms - y.ms);
    this.assets.set(assetId, { ...a, points: sorted });
    this.emit();
    const { error } = await this.client
      .from('media_assets')
      .update({ points: sorted })
      .eq('id', assetId);
    if (error) {
      this.error = error.message;
      await this.loadAssets();
    }
  }

  /** The audio file of a track (the points editor decodes it on this device). */
  async fetchAudio(assetId: string): Promise<ArrayBuffer> {
    const asset = this.assets.get(assetId);
    if (!asset) throw new Error('Arquivo não encontrado');
    return (await this.download(asset)).arrayBuffer();
  }

  /**
   * Computes and saves a track's waveform if it has none yet (tracks uploaded before the
   * player had waveforms). GM only; once per track.
   */
  ensurePeaks(assetId: string): Promise<void> {
    const asset = this.assets.get(assetId);
    if (!this.user.isGm || !asset || asset.peaks) return Promise.resolve();
    let p = this.peaking.get(assetId);
    if (!p) {
      p = this.fetchAudio(assetId)
        .then(decodeOffline)
        .then(async (buffer) => {
          const peaks = storedPeaks(buffer);
          const current = this.assets.get(assetId);
          if (current) this.assets.set(assetId, { ...current, peaks });
          this.emit();
          await this.client.from('media_assets').update({ peaks }).eq('id', assetId);
        })
        .catch(() => {
          // No waveform is not an error worth showing: the player draws a plain bar instead.
        });
      this.peaking.set(assetId, p);
    }
    return p;
  }

  /** Expected and actual position of a channel on this device (for the GM panel and tests). */
  debugPosition(channel: 'music' | 'ambience') {
    const row = this.rows[channel];
    const asset = row?.asset_id ? this.assets.get(row.asset_id) : undefined;
    const serverNow = this.clock.now();
    return {
      serverNow,
      expected: row ? positionAt(row, serverNow, asset?.duration_ms ?? null).positionMs : null,
      actual: this.engine.heardPosition(channel),
      clockError: this.clock.error,
      sync: this.engine.syncInfo(channel),
    };
  }
}
