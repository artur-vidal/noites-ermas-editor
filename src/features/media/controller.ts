import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { subscribeThenLoad } from '../../lib/realtime';
import { AudioEngine, type AudioChannel } from './audioEngine';
import { ServerClock } from './clock';
import * as cmd from './commands';
import {
  positionAt,
  readiness,
  START_LEAD_MS,
  type Channel,
  type ClientState,
  type PlaybackRow,
} from './timeline';

export type MediaKind = 'music' | 'ambience' | 'sfx' | 'video';

export interface MediaAsset {
  id: string;
  kind: MediaKind;
  title: string;
  storage_path: string;
  duration_ms: number | null;
  size_bytes: number | null;
}

export interface MediaSnapshot {
  joined: boolean;
  rows: Partial<Record<Channel, PlaybackRow>>;
  assets: MediaAsset[];
  clients: ClientState[];
  /** Channels whose current media is still downloading on this device. */
  loading: Partial<Record<Channel, boolean>>;
  /** Cutscene to show when the video channel is active; `loaded` once it can play here. */
  video: { row: PlaybackRow; loaded: boolean; asset: MediaAsset | null } | null;
  localVolume: Record<AudioChannel, number>;
  error: string | null;
}

const ROW_COLUMNS =
  'channel, asset_id, status, token, started_at, offset_ms, loop, volume, fade_in_ms, fade_out_ms, transition, start_with, stop_audio, rev, updated_at';
const VOLUME_KEY = 'vagalumes:volume';
const TICK_MS = 1000;
const TRACK_DEBOUNCE_MS = 150;
/** Music/ambience recently played stay decoded this many at a time (quick replays). */
const KEEP_RECENT = 2;

/**
 * supabase-js reuses a channel with the same topic, so a new controller must wait until the
 * previous one's channels are fully removed (React remounts, logins) before subscribing.
 */
let teardown: Promise<unknown> = Promise.resolve();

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
  private autoStarted = new Set<string>();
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
      assets: [...this.assets.values()].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')),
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
      });
    // Loaded once joined (and after every reconnect), not also right away.
    this.stopLoadFallback = subscribeThenLoad(this.rowsChannel, () => void this.loadAll());

    this.connectSession(generation);

    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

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
        ({ payload }) => void this.onSfx(payload as { assetId: string }),
      )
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
    await this.loadAssets();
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
    const { data } = await this.client
      .from('media_assets')
      .select('id, kind, title, storage_path, duration_ms, size_bytes');
    this.assets = new Map((data as MediaAsset[] | null)?.map((a) => [a.id, a]) ?? []);
    // A playback order may have arrived before its asset was known here: re-apply.
    await this.apply();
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
    this.maybeAutoStart();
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
          `${asset.id}|${row.token}|${row.started_at}|${row.offset_ms}|${row.loop}`,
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
    if (!this.joined) return;
    for (const ch of ['music', 'ambience'] as const) {
      const row = this.rows[ch];
      const asset = row?.asset_id ? this.assets.get(row.asset_id) : undefined;
      if (!row || row.status !== 'playing' || !asset) continue;
      void this.buffers.get(asset.id)?.then((buf) => {
        this.engine.correctDrift(ch, row, buf, this.clock.now());
      });
    }
    this.maybeAutoStart();
    // The GM closes a finished cutscene for everyone (its music, if any, keeps going).
    if (this.user.isGm && cmd.videoEnded(this.rows, this.commandContext())) void this.stop('video');
  }

  // ----- GM: start when everyone is ready -----

  private maybeAutoStart(): void {
    if (!this.user.isGm) return;
    for (const ch of ['music', 'video'] as const) {
      const row = this.rows[ch];
      if (!row || row.status !== 'preparing' || !row.token || this.autoStarted.has(row.token))
        continue;
      // Music chosen for a cutscene starts with it, once both are loaded everywhere.
      if (ch === 'music' && cmd.musicWaitsForVideo(this.rows)) continue;
      const allReady =
        readiness(this.clients, ch, row.token).allReady &&
        (ch !== 'video' ||
          !cmd.musicWaitsForVideo(this.rows) ||
          readiness(this.clients, 'music', this.rows.music!.token).allReady);
      if (allReady) {
        this.autoStarted.add(row.token);
        void this.startNow(ch);
      }
    }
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

  private async onSfx({ assetId }: { assetId: string }): Promise<void> {
    if (!this.joined) return;
    // A sound uploaded moments ago may not be in this device's library yet.
    if (!this.assets.has(assetId)) await this.loadAssets();
    const asset = this.assets.get(assetId);
    if (!asset) return;
    this.engine.playSfx(await this.buffer(asset));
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
    this.rows = rows;
    this.updateClock();
    this.emit();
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
      newToken: () => crypto.randomUUID(),
      lead: START_LEAD_MS,
      musicAudible: this.musicAudible,
    };
  }

  // ----- GM controls (RLS: only the GM can change playback_state) -----

  /** Music: everyone loads first; playback starts when all joined clients are ready. */
  async prepareMusic(assetId: string): Promise<void> {
    await this.clock.ensure();
    const m = this.rows.music;
    this.musicAudible = m?.status === 'playing' || (m?.status === 'preparing' && this.musicAudible);
    return this.commit(cmd.prepareMusic(this.rows, this.commandContext(), assetId));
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
    await this.sessionChannel?.send({ type: 'broadcast', event: 'sfx', payload: { assetId } });
  }

  /** Expected and actual position of a channel on this device (for the GM panel and tests). */
  debugPosition(channel: 'music' | 'ambience') {
    const row = this.rows[channel];
    const asset = row?.asset_id ? this.assets.get(row.asset_id) : undefined;
    const serverNow = this.clock.now();
    return {
      serverNow,
      expected: row ? positionAt(row, serverNow, asset?.duration_ms ?? null).positionMs : null,
      actual: this.engine.position(channel),
      clockError: this.clock.error,
      sync: this.engine.syncInfo(channel),
    };
  }
}
