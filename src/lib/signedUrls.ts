import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Shared cache of signed URLs for private storage objects.
 *
 * Every signed URL carries a fresh token, so asking for a new one on each mount gives the
 * browser a URL it has never seen: the image is fetched again and blinks in late. Reusing
 * one URL per object while it's valid turns screen and persona switches into cache hits.
 * The cache is also kept in this browser's storage (per account), so a reload or a new tab
 * reuses the same URLs and the images come from the HTTP cache instead of the network.
 * Objects asked for in the same moment are signed in one request per bucket.
 */

/**
 * Seconds a signed URL lives. A signed URL works for whoever holds it, so keep it to about one
 * session (hidden portraits and handouts are game secrets); long enough that a reload during
 * the session reuses it.
 */
const TTL = 12 * 60 * 60;
const MARGIN = 5 * 60 * 1000; // stop handing out a URL this long before it expires
const STORAGE_KEY = 'vg-signed-urls';
const MAX_STORED = 300;

type Entry = { url: string; expires: number };

const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<string | null>>();
const warmed = new Set<string>();
/** Paths waiting to be signed, per bucket, with the callbacks of everyone waiting. */
const queue = new Map<string, Map<string, ((url: string | null) => void)[]>>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
/** Whose URLs these are: the persisted cache is per account. */
let owner: string | null = null;

/**
 * Cache-Control for uploads: every upload gets a new path (a timestamp or uuid in the name) and
 * is never overwritten, so browsers may keep it as long as they like.
 */
export const IMMUTABLE_CACHE = '31536000';

const keyOf = (bucket: string, path: string) => `${bucket}/${path}`;

function readStored(): { owner: string; entries: Record<string, Entry> } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as { owner: string; entries: Record<string, Entry> }) : null;
  } catch {
    return null;
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

function persistNow() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = null;
  if (!owner) return;
  const now = Date.now();
  const live = [...cache].filter(([, e]) => e.expires - MARGIN > now);
  // Newest last in the Map; keep the most recent ones.
  const entries = Object.fromEntries(live.slice(-MAX_STORED));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ owner, entries }));
  } catch {
    // Storage full or blocked: the in-memory cache still works.
  }
}

let listening = false;
function persistSoon() {
  if (!owner || persistTimer) return;
  persistTimer = setTimeout(persistNow, 500);
  // Leaving (or reloading) before the timer fires: save right away.
  if (!listening && typeof window !== 'undefined') {
    listening = true;
    window.addEventListener('pagehide', () => {
      if (persistTimer) persistNow();
    });
  }
}

/**
 * The signed-in account (null when signed out). Loads that account's saved URLs; another
 * account (or signing out) drops the previous one's, in memory and in storage.
 */
export function setSignedUrlOwner(id: string | null): void {
  if (id === owner) return;
  owner = id;
  cache.clear();
  warmed.clear();
  const stored = readStored();
  if (id && stored?.owner === id) {
    const now = Date.now();
    for (const [k, e] of Object.entries(stored.entries ?? {})) {
      if (e && typeof e.url === 'string' && e.expires - MARGIN > now) cache.set(k, e);
    }
  } else if (stored) {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Blocked storage: nothing was saved either.
    }
  }
}

/** The cached URL, if it's still comfortably valid. */
export function cachedSignedUrl(bucket: string, path: string): string | null {
  const hit = cache.get(keyOf(bucket, path));
  return hit && hit.expires - MARGIN > Date.now() ? hit.url : null;
}

/** Signs everything queued so far: one request per bucket. */
function flush() {
  flushTimer = null;
  const client = supabase;
  const batches = [...queue];
  queue.clear();
  for (const [bucket, waiting] of batches) {
    const paths = [...waiting.keys()];
    const started = Date.now();
    const settle = (urls: Map<string, string>) => {
      for (const [path, callbacks] of waiting) {
        const url = urls.get(path) ?? null;
        if (url) cache.set(keyOf(bucket, path), { url, expires: started + TTL * 1000 });
        for (const cb of callbacks) cb(url);
      }
      if (urls.size) persistSoon();
    };
    if (!client) {
      settle(new Map());
      continue;
    }
    void client.storage
      .from(bucket)
      .createSignedUrls(paths, TTL)
      .then(
        ({ data }) => {
          const urls = new Map<string, string>();
          for (const item of data ?? []) {
            if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
          }
          settle(urls);
        },
        () => settle(new Map()),
      );
  }
}

/** A signed URL for `path`, reused across components while valid; concurrent asks share one request. */
export function signedUrl(bucket: string, path: string): Promise<string | null> {
  const hit = cachedSignedUrl(bucket, path);
  if (hit) return Promise.resolve(hit);
  if (!supabase) return Promise.resolve(null);
  const key = keyOf(bucket, path);
  let p = pending.get(key);
  if (!p) {
    p = new Promise<string | null>((resolve) => {
      let waiting = queue.get(bucket);
      if (!waiting) queue.set(bucket, (waiting = new Map()));
      const callbacks = waiting.get(path) ?? [];
      callbacks.push(resolve);
      waiting.set(path, callbacks);
      flushTimer ??= setTimeout(flush, 0);
    }).finally(() => pending.delete(key));
    pending.set(key, p);
  }
  return p;
}

/**
 * Signs and downloads images ahead of time, so showing them later is instant. `low` for
 * images that may never be shown (they then don't compete with what is on screen).
 */
export function prefetchImages(
  bucket: string,
  paths: (string | null | undefined)[],
  priority: 'auto' | 'low' = 'auto',
): void {
  for (const path of paths) {
    if (!path) continue;
    void signedUrl(bucket, path).then((url) => {
      if (!url || warmed.has(url)) return;
      warmed.add(url);
      const img = new Image();
      img.decoding = 'async';
      if (priority === 'low') img.fetchPriority = 'low';
      img.src = url;
    });
  }
}

/** Path of the list thumbnail stored next to an image (`a/b-1.webp` → `a/b-1-thumb.webp`). */
export function thumbPathFor(path: string): string {
  return path.replace(/(\.webp)?$/, '-thumb.webp');
}

/**
 * Makes the missing list thumbnail of an image uploaded before thumbnails existed: downloads
 * the image, shrinks it with `make`, stores it next to it. Returns the new path, or null.
 */
export async function createThumbFor(
  bucket: string,
  path: string,
  make: (image: Blob) => Promise<Blob>,
): Promise<string | null> {
  if (!supabase) return null;
  const url = await signedUrl(bucket, path);
  if (!url) return null;
  const res = await fetch(url);
  if (!res.ok) return null;
  const thumb = thumbPathFor(path);
  const { error } = await supabase.storage
    .from(bucket)
    .upload(thumb, await make(await res.blob()), {
      contentType: 'image/webp',
      upsert: true,
      cacheControl: IMMUTABLE_CACHE,
    });
  return error ? null : thumb;
}

/** Hook form of `signedUrl`: returns the cached URL on the first render when there is one. */
export function useSignedUrl(bucket: string, path: string | null): string | null {
  const [state, setState] = useState<{ path: string; url: string } | null>(() => {
    const url = path ? cachedSignedUrl(bucket, path) : null;
    return path && url ? { path, url } : null;
  });

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void signedUrl(bucket, path).then((url) => {
      if (!cancelled && url)
        setState((s) => (s?.path === path && s.url === url ? s : { path, url }));
    });
    return () => {
      cancelled = true;
    };
  }, [bucket, path]);

  if (!path) return null;
  if (state?.path === path) return state.url;
  // Path changed this render (e.g. another persona): use the cache before the effect runs.
  return cachedSignedUrl(bucket, path);
}
