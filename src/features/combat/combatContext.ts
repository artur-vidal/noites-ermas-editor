import { createContext, useContext } from 'react';
import type { CombatEntry, CombatState } from './combat';

export interface CombatContextValue {
  /** The shared row (everyone). Null while loading. */
  state: CombatState | null;
  /** Full entries: the GM only (empty for players). */
  entries: CombatEntry[];
  /** Apply a local change right away (the server echo confirms it). */
  patchEntries: (fn: (list: CombatEntry[]) => CombatEntry[]) => void;
  patchState: (fn: (s: CombatState | null) => CombatState | null) => void;
  /** The player's own characters (to tell them it's their turn). */
  myCharacterIds: string[];
}

export const CombatContext = createContext<CombatContextValue | null>(null);

export function useCombat(): CombatContextValue {
  const ctx = useContext(CombatContext);
  if (!ctx) throw new Error('useCombat must be used inside <CombatProvider>');
  return ctx;
}
