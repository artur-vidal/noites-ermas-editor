import { createContext, useContext, useEffect } from 'react';
import type { Derived } from '../sheet/derived';
import type { DiceTerm, RollKind, RollMeta, RollRow } from '../../rules/dice';

/** The character whose sheet is open: quick rolls (hit, dodge, tests) use its numbers. */
export interface DiceCharacter {
  id: string;
  name: string;
  derived: Derived;
  luck: number;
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

export interface DiceState {
  /** Newest first. */
  rolls: RollRow[];
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Rolls by others since the drawer was last open. */
  unseen: number;
  character: DiceCharacter | null;
  setCharacter: (c: DiceCharacter | null) => void;
  /** Rolled in secret (GM) / only for the GM (player). */
  secret: boolean;
  setSecret: (secret: boolean) => void;
  /** The roll the stage is showing (the user's latest), and whether it is still tumbling. */
  stage: { pending: DiceTerm[] | null; row: RollRow | null; error: string | null };
  roll: (req: RollRequest) => Promise<RollRow | null>;
  addLuck: (rollId: number, n: number) => Promise<string | null>;
  clear: () => Promise<void>;
}

export const DiceContext = createContext<DiceState | null>(null);

export function useDice(): DiceState {
  const ctx = useContext(DiceContext);
  if (!ctx) throw new Error('useDice must be used inside <DiceProvider>');
  return ctx;
}

/** Register the open sheet's character while the component is mounted. */
export function useDiceCharacter(c: DiceCharacter | null) {
  const { setCharacter } = useDice();
  useEffect(() => {
    setCharacter(c);
  }, [c, setCharacter]);
  useEffect(() => () => setCharacter(null), [setCharacter]);
}
