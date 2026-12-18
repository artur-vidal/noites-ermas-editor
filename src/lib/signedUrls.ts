import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Shared cache of signed URLs for private storage objects.
 *
 * Every signed URL carries a fresh token, so asking for a new one on each mount gives the
 * browser a URL it has never seen: the image is fetched again and blinks in late. Reusing
 * one URL per object while it's valid turns screen and persona switches into cache hits.
 */

const TTL = 60 * 60; // seconds a signed URL lives
const MARGIN = 5 * 60 * 1000; // stop handing out a URL this long before it expires

type Entry = { url: string; expires: number };

const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<string | null>>();
const warmed = new Set<string>();

const keyOf = (bucket: string, path: string) => `${bucket}/${path}`;

/** The cached URL, if it's still comfortably valid. */
export function cachedSignedUrl(bucket: string, path: string): string | null {
  const hit = cache.get(keyOf(bucket, path));
  return hit && hit.expires - MARGIN > Date.now() ? hit.url : null;
}

/** A signed URL for `path`, reused across components while valid; concurrent asks share one request. */
export function signedUrl(bucket: string, path: string): Promise<string | null> {
  const hit = cachedSignedUrl(bucket, path);
  if (hit) return Promise.resolve(hit);
  if (!supabase) return Promise.resolve(null);
  const key = keyOf(bucket, path);
  let p = pending.get(key);
  if (!p) {
    const started = Date.now();
    p = supabase.storage
      .from(bucket)
      .createSignedUrl(path, TTL)
      .then(({ data }) => {
        if (!data) return null;
        cache.set(key, { url: data.signedUrl, expires: started + TTL * 1000 });
        return data.signedUrl;
      })
      .finally(() => pending.delete(key));
    pending.set(key, p);
  }
  return p;
}

/** Signs and downloads images ahead of time, so showing them later is instant. */
export function prefetchImages(bucket: string, paths: (string | null | undefined)[]): void {
  for (const path of paths) {
    if (!path) continue;
    void signedUrl(bucket, path).then((url) => {
      if (!url || warmed.has(url)) return;
      warmed.add(url);
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
    });
  }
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
