import { createContext, useContext, useEffect } from 'react';
import type { Derived } from '../sheet/derived';
import type { DiceTerm, RollKind, RollMeta, RollRow } from '../../rules/dice';

/** The character whose sheet is open: quick rolls (hit, dodge, tests) use its numbers. */
export interface DiceCharacter {
  id: string;
  name: string;
  derived: Derived;
  luck: number;
  /** NPC sheets have no Cargas de Sorte: no luck controls, criticals cost nothing. */
  noLuck?: boolean;
}

export interface RollRequest {
  kind: RollKind;
  label: string;
  terms: DiceTerm[];
  modifier?: number;
  luck?: number;
  meta?: RollMeta;
  /** Use the open sheet's character (default: yes when there is one). */
  withCharacter?: boolean;
  /** Roll for this character instead of the open sheet's (e.g. initiative from the banner). */
  characterId?: string;
}

/** What the dice can do. Stable for the whole session: using it never re-renders anything. */
export interface DiceActions {
  setOpen: (open: boolean) => void;
  setCharacter: (c: DiceCharacter | null) => void;
  /** The open sheet's character right now (for event handlers; not reactive). */
  getCharacter: () => DiceCharacter | null;
  setSecret: (secret: boolean) => void;
  roll: (req: RollRequest) => Promise<RollRow | null>;
  addLuck: (rollId: number, n: number) => Promise<string | null>;
  /** Asks for the table's log (it is fetched the first time someone looks at it). */
  loadLog: () => void;
  clear: () => Promise<void>;
}

export interface DiceView {
  /** Newest first. */
  rolls: RollRow[];
  open: boolean;
  /** Rolls by others since the drawer was last open. */
  unseen: number;
  character: DiceCharacter | null;
  /** Rolled in secret (GM) / only for the GM (player). */
  secret: boolean;
  /** The roll the stage is showing (the user's latest), and whether it is still tumbling. */
  stage: { pending: DiceTerm[] | null; row: RollRow | null; error: string | null };
}

export type DiceState = DiceView & DiceActions;

export const DiceActionsContext = createContext<DiceActions | null>(null);
export const DiceViewContext = createContext<DiceView | null>(null);
/** Just the bookmark's needs: changes only when the drawer opens/closes or a roll arrives. */
export const DiceBadgeContext = createContext<{ open: boolean; unseen: number }>({
  open: false,
  unseen: 0,
});
/** True while a roll can start: a sheet is open and no roll of mine is tumbling. */
export const DiceReadyContext = createContext(false);
/** True while one of my rolls is tumbling. */
export const DiceBusyContext = createContext(false);

export function useDiceActions(): DiceActions {
  const ctx = useContext(DiceActionsContext);
  if (!ctx) throw new Error('useDice must be used inside <DiceProvider>');
  return ctx;
}

/**
 * Everything: the log, the stage, the actions. Re-renders on every roll by anyone, so only
 * the dice drawer and pages that show the log use it; the rest use the narrower hooks.
 */
export function useDice(): DiceState {
  const actions = useDiceActions();
  const view = useContext(DiceViewContext);
  if (!view) throw new Error('useDice must be used inside <DiceProvider>');
  return { ...view, ...actions };
}

export function useDiceBadge(): { open: boolean; unseen: number } {
  return useContext(DiceBadgeContext);
}

export function useDiceReady(): boolean {
  return useContext(DiceReadyContext);
}

export function useDiceBusy(): boolean {
  return useContext(DiceBusyContext);
}

/** Register the open sheet's character while the component is mounted. */
export function useDiceCharacter(c: DiceCharacter | null) {
  const { setCharacter } = useDiceActions();
  useEffect(() => {
    setCharacter(c);
  }, [c, setCharacter]);
  useEffect(() => () => setCharacter(null), [setCharacter]);
}
