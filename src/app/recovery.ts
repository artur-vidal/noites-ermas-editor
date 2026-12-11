import { lazy, type ComponentType } from 'react';

const RELOAD_KEY = 'vg-reloaded-for-new-version';

/**
 * After a new version is published, a tab opened before it still asks for the old files of
 * the pages it hasn't visited yet, and they no longer exist. Reload once to get the new
 * version (a timestamp stops a reload loop if the files really are unreachable).
 */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 20_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Storage blocked: reload anyway, once per page load.
  }
  window.location.reload();
  return true;
}

/** The browser couldn't fetch one of the app's files. */
export const isChunkError = (e: unknown) =>
  e instanceof Error &&
  /dynamically imported module|Importing a module script failed|error loading dynamically/i.test(
    e.message,
  );

/** `lazy()` for a page, reloading once when its file is gone after a new version. */
export function lazyPage<T extends ComponentType<object>>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((e: unknown) => {
      if (isChunkError(e) && reloadForNewVersion()) {
        // The page is reloading; keep the fallback on screen meanwhile.
        return new Promise<{ default: T }>(() => {});
      }
      throw e;
    }),
  );
}
