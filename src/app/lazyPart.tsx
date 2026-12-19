import type { ComponentType } from 'react';
import { lazyPage } from './recovery';

/**
 * A component whose code is fetched on demand, like `lazy()`, plus `preload()` to fetch it
 * ahead of time (e.g. when the browser is idle). Once preloaded it renders right away, without
 * suspending even for a moment, so tabs and drawers open exactly as if it were never split.
 */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const fetchIt = () =>
    (pending ??= load().then((c) => {
      loaded = c;
      return c;
    }));
  const Lazy = lazyPage(() => fetchIt().then((c) => ({ default: c as ComponentType<object> })));

  function Part(props: P) {
    const Loaded = loaded;
    return Loaded ? <Loaded {...props} /> : <Lazy {...props} />;
  }
  /** Fetch the code now (errors are left for the render, which reloads on a stale deploy). */
  Part.preload = () => {
    fetchIt().catch(() => {
      pending = null;
    });
  };
  return Part;
}
