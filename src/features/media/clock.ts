import type { SupabaseClient } from '@supabase/supabase-js';
import { estimateOffset, type ClockSample } from './timeline';

const SAMPLES = 7;
const RESYNC_MS = 60_000;

/** Local monotonic-ish wall time in ms. */
const localNow = () => performance.timeOrigin + performance.now();

/**
 * Estimate of the server clock, shared by every client. Synchronized with a few
 * round trips to `server_time()` (keeping the fastest), refreshed every minute.
 */
export class ServerClock {
  offset = 0;
  error = Infinity;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly client: SupabaseClient) {}

  now(): number {
    return localNow() + this.offset;
  }

  async sync(): Promise<void> {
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

  start(): void {
    void this.sync();
    this.timer ??= setInterval(() => void this.sync(), RESYNC_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
