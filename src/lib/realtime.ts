import type { RealtimeChannel } from '@supabase/supabase-js';

/** How long to wait for the live connection before loading without it. */
const JOIN_GRACE_MS = 4000;

/**
 * Subscribes `channel` and loads the data once it is joined, and again after every rejoin
 * (reconnects), so changes made before the subscription took effect aren't missed.
 *
 * Loading only once joined (instead of right away AND on join) fetches each store once at
 * start. If the join fails or takes too long (realtime blocked, server busy), it loads
 * anyway, so the page still shows data without live updates.
 *
 * Returns a function that cancels the fallback timer (call it in the effect's cleanup).
 */
export function subscribeThenLoad(channel: RealtimeChannel, load: () => void): () => void {
  let loaded = false;
  const fallback = () => {
    if (loaded) return;
    loaded = true;
    load();
  };
  const timer = setTimeout(fallback, JOIN_GRACE_MS);
  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      clearTimeout(timer);
      loaded = true;
      load();
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      clearTimeout(timer);
      fallback();
    }
  });
  return () => clearTimeout(timer);
}
