import { createContext, useContext, useSyncExternalStore } from 'react';
import type { MediaController, MediaSnapshot } from './controller';

export const MediaContext = createContext<MediaController | null>(null);

export function useMediaController(): MediaController | null {
  return useContext(MediaContext);
}

const EMPTY: MediaSnapshot = {
  joined: false,
  rows: {},
  assetsLoaded: false,
  folders: [],
  musicHeard: undefined,
  musicBefore: null,
  assets: [],
  clients: [],
  loading: {},
  video: null,
  localVolume: { music: 1, ambience: 1, sfx: 1, video: 1 },
  sfxVolume: 1,
  sfxPlaying: 0,
  error: null,
};
const noop = () => () => {};

export function useMedia(): MediaSnapshot {
  const c = useContext(MediaContext);
  return useSyncExternalStore(c ? c.subscribe : noop, c ? c.getSnapshot : () => EMPTY);
}
