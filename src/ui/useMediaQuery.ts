import { useSyncExternalStore } from 'react';

/** Phones: the bottom bar instead of the bookmarks (matches the CSS breakpoint). */
export const PHONE = '(max-width: 767px)';
/** Phones and tablets: the bookmarks start collapsed. */
export const NARROW = '(max-width: 1099px)';

/** True while the media query matches; follows resizes and rotations. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia?.(query);
      mq?.addEventListener('change', notify);
      return () => mq?.removeEventListener('change', notify);
    },
    () => !!window.matchMedia?.(query).matches,
    () => false,
  );
}
