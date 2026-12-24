/** The media page and its points editor (one route per track). */
export const MEDIA_PATH = '/mestre/midia';
export const pointsPath = (assetId: string) => `${MEDIA_PATH}/pontos/${assetId}`;

/** The media page remembers its open tab for the session (see MediaPage). */
export const MEDIA_TAB_KEY = 'vg-media-tab';

export function rememberMediaTab(tab: 'music' | 'ambience' | 'sfx' | 'video'): void {
  try {
    sessionStorage.setItem(MEDIA_TAB_KEY, tab);
  } catch {
    // storage unavailable
  }
}
