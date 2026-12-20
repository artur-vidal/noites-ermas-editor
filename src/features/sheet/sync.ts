import { normalizeSheet, type Sheet } from './schema';
import { getAt, pathKey, setAt, type Path } from './path';

export interface CharacterRow {
  id: string;
  owner_id: string;
  name: string;
  data: unknown;
  version: number;
  updated_by: string | null;
  /** 'npc' = one of the GM's NPC sheets (absent in older rows and tests = a player's). */
  kind?: 'pc' | 'npc';
  /** The codex NPC an NPC sheet belongs to. */
  npc_id?: string | null;
}

export interface Patch {
  path: Path;
  value: unknown;
}

/**
 * A live change of the sheet: the batch saved (applied on top of version - 1), or `reload`
 * when the change can't be described as a batch (the GM renamed it, a backup was restored).
 */
export interface SheetChange {
  version: number;
  by: string | null;
  patches?: Patch[];
  reload?: boolean;
}

/** Network operations, abstracted so the engine can be unit-tested without Supabase. */
export interface Transport {
  load(id: string): Promise<CharacterRow>;
  /** Just the stored version (a cheap check after a reconnect). Without it, reconnects reload. */
  loadVersion?(id: string): Promise<number>;
  patch(id: string, patches: Patch[]): Promise<number>;
  /** Calls `onChange` for every remote change and `onReconnect` whenever the live connection becomes ready. */
  subscribe(
    id: string,
    onChange: (change: SheetChange) => void,
    onReconnect: () => void,
  ): () => void;
}

/** The server refused the change itself (not allowed): retrying won't help. */
export class PatchRejectedError extends Error {}

export type SyncStatus = 'loading' | 'saved' | 'pending' | 'saving' | 'offline' | 'error';

export interface SheetSnapshot {
  status: SyncStatus;
  sheet: Sheet;
  row: CharacterRow | null;
  error: string | null;
  /** The last change that came from the server after the first load (see RemoteChange). */
  remote: RemoteChange | null;
}

/**
 * A newer server copy arrived (realtime or a reload). `by` is who saved it; `before`/`after`
 * are the stored documents, so a field can tell whether this change touched it (and light up
 * when someone else changed it).
 */
export interface RemoteChange {
  seq: number;
  by: string | null;
  before: unknown;
  after: unknown;
}

interface PendingChange {
  path: Path;
  value: unknown;
  seq: number;
  dueAt: number;
}

const RETRY_MIN_MS = 2_000;
const RETRY_MAX_MS = 30_000;

/**
 * Keeps one character sheet in sync with the server.
 *
 * - Local edits show immediately (they are layered over the last server copy).
 * - Edits are sent field by field after `delay` ms, one request at a time, in order.
 * - Remote changes replace the server copy; fields with unsent local edits keep the local value.
 * - Failed requests stay queued and are retried with backoff.
 */
export class SheetSync {
  private server: CharacterRow | null = null;
  private pending = new Map<string, PendingChange>();
  private seq = 0;
  private sending = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retryMs = RETRY_MIN_MS;
  private failed = false;
  private error: string | null = null;
  private loadError = false;
  private unsubscribe: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private snapshot: SheetSnapshot;
  /** Stored document with pending edits applied, before normalization. */
  private raw: unknown = {};
  private rawJson = '';
  private sheet: Sheet = normalizeSheet({});
  private disposed = false;
  private remote: RemoteChange | null = null;
  private remoteSeq = 0;
  /** The load in flight, if any (changes and reconnects wait for it). */
  private loading: Promise<void> | null = null;

  constructor(
    private readonly id: string,
    private readonly transport: Transport,
    private readonly now: () => number = Date.now,
  ) {
    this.snapshot = {
      status: 'loading',
      sheet: normalizeSheet({}),
      row: null,
      error: null,
      remote: null,
    };
  }

  // ----- lifecycle -----

  async start(): Promise<void> {
    this.disposed = false;
    this.unsubscribe?.();
    this.unsubscribe = this.transport.subscribe(
      this.id,
      (change) => this.onChange(change),
      () => void this.catchUp(),
    );
    await this.reload();
  }

  /**
   * The live connection is (again) ready: anything saved before it took effect was missed.
   * Asks for the stored version only and reloads the sheet only if it is newer.
   */
  private async catchUp(): Promise<void> {
    await this.loading;
    if (!this.server || !this.transport.loadVersion) return this.reload();
    try {
      const version = await this.transport.loadVersion(this.id);
      if (this.server && version > this.server.version) await this.reload();
    } catch {
      await this.reload();
    }
  }

  /** A live change: applied on top of our copy when it follows it, otherwise reload. */
  private onChange(change: SheetChange): void {
    if (this.loading) {
      // Decide once the load in flight has landed (it may or may not include this change).
      void this.loading.then(() => this.onChange(change));
      return;
    }
    const server = this.server;
    if (!server) return;
    if (change.version <= server.version) return; // ours (already applied) or old
    if (change.reload || !change.patches || change.version !== server.version + 1) {
      void this.reload();
      return;
    }
    let data = server.data;
    for (const p of change.patches) data = setAt(data, p.path, p.value);
    this.receive({ ...server, data, version: change.version, updated_by: change.by });
  }

  /** Stops listening for remote changes, but still sends anything that's queued. */
  dispose(): void {
    this.disposed = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.schedule();
  }

  private reload(): Promise<void> {
    const run = (async () => {
      try {
        const row = await this.transport.load(this.id);
        this.loadError = false;
        this.receive(row);
      } catch (e) {
        this.loadError = true;
        this.error = (e as Error).message;
        this.emit();
      }
    })();
    const done = run.finally(() => {
      if (this.loading === done) this.loading = null;
    });
    this.loading = done;
    return done;
  }

  // ----- store interface (useSyncExternalStore) -----

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): SheetSnapshot => this.snapshot;

  hasUnsavedChanges(): boolean {
    return this.pending.size > 0;
  }

  // ----- edits -----

  /** Change one field. `delay` batches fast typing; use 0 for clicks and selects. */
  set(path: Path, value: unknown, delay = 400): void {
    // Missing objects along the path are created by the server, but a missing LIST can't be:
    // ["personas","0","nome"] on a new sheet would become {"0": …}. So when a list on the way
    // doesn't exist yet, write that list whole (from the normalized sheet) instead.
    for (let i = 1; i < path.length; i++) {
      const prefix = path.slice(0, i);
      const stored = getAt(this.raw, prefix);
      if (stored !== null && typeof stored === 'object') continue; // exists
      const normalized = getAt(this.snapshot.sheet, prefix);
      if (Array.isArray(normalized)) {
        value = setAt(normalized, path.slice(i), value);
        path = prefix;
        break;
      }
    }

    const key = pathKey(path);
    this.pending.set(key, { path, value, seq: ++this.seq, dueAt: this.now() + delay });
    this.emit();
    this.schedule();
  }

  /** Send everything queued right away (e.g. on blur or before leaving). */
  flush(): void {
    for (const change of this.pending.values()) change.dueAt = 0;
    this.schedule();
  }

  private schedule(): void {
    if (this.sending || this.pending.size === 0) return;
    if (this.disposed) {
      // Leaving the page: send what's left right away, no timers.
      if (!this.failed) {
        for (const change of this.pending.values()) change.dueAt = 0;
        void this.send();
      }
      return;
    }
    if (this.timer) clearTimeout(this.timer);
    const nextDue = Math.min(...[...this.pending.values()].map((c) => c.dueAt));
    const wait = this.failed ? this.retryMs : Math.max(0, nextDue - this.now());
    this.timer = setTimeout(() => void this.send(), wait);
  }

  private async send(): Promise<void> {
    this.timer = null;
    if (this.sending) return;
    const now = this.now();
    const batch = [...this.pending.values()]
      .filter((c) => this.failed || c.dueAt <= now)
      .sort((a, b) => a.seq - b.seq);
    if (batch.length === 0) return this.schedule();

    this.sending = true;
    this.emit();
    try {
      const version = await this.transport.patch(
        this.id,
        batch.map((c) => ({ path: c.path, value: c.value })),
      );
      // Apply the acknowledged changes to our copy of the server document now. Waiting for the
      // realtime echo would briefly show the old data (and later edits could be based on it).
      if (this.server && version >= this.server.version) {
        let data = this.server.data;
        for (const c of batch) data = setAt(data, c.path, c.value);
        this.server = { ...this.server, data, version };
      }
      for (const sent of batch) {
        const key = pathKey(sent.path);
        // Only clear it if it wasn't edited again while the request was in flight.
        if (this.pending.get(key)?.seq === sent.seq) this.pending.delete(key);
      }
      this.failed = false;
      this.error = null;
      this.retryMs = RETRY_MIN_MS;
    } catch (e) {
      this.error = (e as Error).message;
      if (e instanceof PatchRejectedError) {
        // Drop the refused changes (unless edited again meanwhile) and show the server's copy.
        for (const sent of batch) {
          const key = pathKey(sent.path);
          if (this.pending.get(key)?.seq === sent.seq) this.pending.delete(key);
        }
        void this.reload();
      } else {
        this.failed = true;
        this.retryMs = Math.min(this.retryMs * 2, RETRY_MAX_MS);
      }
    } finally {
      this.sending = false;
      this.emit();
      this.schedule();
    }
  }

  // ----- remote changes -----

  private receive(row: CharacterRow): void {
    const prev = this.server;
    if (prev && row.version < prev.version) return; // stale/out of order
    if (prev && row.version > prev.version) {
      this.remote = {
        seq: ++this.remoteSeq,
        by: row.updated_by,
        before: prev.data,
        after: row.data,
      };
    }
    this.server = row;
    this.emit();
  }

  // ----- snapshot -----

  private status(): SyncStatus {
    if (!this.server) return this.loadError ? 'error' : 'loading';
    if (this.failed) return 'offline';
    if (this.sending) return 'saving';
    if (this.pending.size > 0) return 'pending';
    return 'saved';
  }

  private emit(): void {
    let data: unknown = this.server?.data ?? {};
    const ordered = [...this.pending.values()].sort((a, b) => a.seq - b.seq);
    for (const change of ordered) data = setAt(data, change.path, change.value);
    this.raw = data;
    // Same content (e.g. the server confirming what we already show) → same sheet object, so
    // components reading it don't re-render.
    const json = JSON.stringify(data);
    if (json !== this.rawJson) {
      this.rawJson = json;
      this.sheet = normalizeSheet(data);
    }

    this.snapshot = {
      status: this.status(),
      sheet: this.sheet,
      row: this.server,
      error: this.error,
      remote: this.remote,
    };
    for (const l of this.listeners) l();
  }
}
