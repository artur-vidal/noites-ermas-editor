import { useLocation } from 'react-router';

/** Player sheets live under /ficha; the GM's NPC sheets under the GM pages. */
export const PLAYER_SHEETS = '/ficha';
export const NPC_SHEETS = '/mestre/fichas-npc';

/** The base path of the sheet route this page is on (links between tabs stay on it). */
export function sheetBaseOf(pathname: string): string {
  return pathname === NPC_SHEETS || pathname.startsWith(`${NPC_SHEETS}/`)
    ? NPC_SHEETS
    : PLAYER_SHEETS;
}

export function useSheetBase(): string {
  return sheetBaseOf(useLocation().pathname);
}

/** Link to a sheet's tab: NPC sheets open under the GM pages. */
export function sheetHref(id: string, tab = 'ficha', npc = false): string {
  return `${npc ? NPC_SHEETS : PLAYER_SHEETS}/${id}/${tab}`;
}
