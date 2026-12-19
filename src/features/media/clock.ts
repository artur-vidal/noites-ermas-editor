import type { SupabaseClient } from '@supabase/supabase-js';
import { estimateOffset, type ClockSample } from './timeline';

const SAMPLES = 7;
/** Re-sync this often while something plays, when the estimate is good (error < GOOD_MS)… */
const RESYNC_GOOD_MS = 5 * 60_000;
/** …and this often when it isn't (a poor network gives noisy samples). */
const RESYNC_MS = 60_000;
const GOOD_MS = 20;
/** An estimate this old is re-done before it is used to schedule playback. */
const FRESH_MS = 10 * 60_000;

/** Local monotonic-ish wall time in ms. */
const localNow = () => performance.timeOrigin + performance.now();

/**
 * Estimate of the server clock, shared by every client. Synchronized with a few
 * round trips to `server_time()` (keeping the fastest). It only keeps re-syncing while it is
 * running (the media controller runs it while something is preparing or playing); otherwise
 * the last estimate is kept and refreshed on demand (`ensure()`).
 */
export class ServerClock {
  offset = 0;
  error = Infinity;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private lastSync = -Infinity;
  private syncing: Promise<void> | null = null;

  constructor(private readonly client: SupabaseClient) {}

  now(): number {
    return localNow() + this.offset;
  }

  /** One synchronization (concurrent calls share it). */
  sync(): Promise<void> {
    this.syncing ??= this.measure().finally(() => {
      this.syncing = null;
      this.lastSync = localNow();
      this.schedule();
    });
    return this.syncing;
  }

  private async measure(): Promise<void> {
    const samples: ClockSample[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      const sent = localNow();
      const { data, error } = await this.client.rpc('server_time');
      const received = localNow();
      if (!error && typeof data === 'number') samples.push({ sent, received, server: data });
    }
    if (samples.length > 0) {
      const est = estimateOffset(samples);
      // Keep the better estimate if a later sync is noisier.
      if (est.error <= this.error * 1.5 || this.error === Infinity) {
        this.offset = est.offset;
        this.error = est.error;
      }
    }
  }

  /** Resolves once the estimate is recent enough to schedule playback with. */
  ensure(): Promise<void> {
    if (Number.isFinite(this.error) && localNow() - this.lastSync < FRESH_MS) {
      return Promise.resolve();
    }
    return this.sync();
  }

  /** Keep the estimate fresh (while something prepares or plays). */
  start(): void {
    if (this.running) return;
    this.running = true;
    if (this.syncing) return; // schedule() runs when it lands
    const age = localNow() - this.lastSync;
    if (!Number.isFinite(this.error) || age >= this.interval()) void this.sync();
    else this.schedule(this.interval() - age);
  }

  stop(): void {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private interval(): number {
    return this.error < GOOD_MS ? RESYNC_GOOD_MS : RESYNC_MS;
  }

  private schedule(wait = this.interval()): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.running) return;
    this.timer = setTimeout(() => void this.sync(), wait);
  }
}
