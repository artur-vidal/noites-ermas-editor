import { createContext, useContext, useSyncExternalStore } from 'react';
import type { SheetSnapshot, SheetSync } from './sync';
import type { Sheet } from './schema';
import type { StatusDef } from '../../rules/statuses';
import { useGameLists } from '../campaign/gameListsContext';
import { useAuth } from '../../app/auth/context';
import { derive, type Derived } from './derived';
import { getAt, type Path } from './path';

export const SheetContext = createContext<SheetSync | null>(null);

function useSync(): SheetSync {
  const sync = useContext(SheetContext);
  if (!sync) throw new Error('Sheet fields must be inside <SheetContext.Provider>');
  return sync;
}

export function useSheetSnapshot(): SheetSnapshot {
  const sync = useSync();
  return useSyncExternalStore(sync.subscribe, sync.getSnapshot);
}

/** One derived piece of the snapshot; re-renders only when it changes (compare with Object.is). */
export function useSheetSelect<T>(select: (s: SheetSnapshot) => T): T {
  const sync = useSync();
  return useSyncExternalStore(sync.subscribe, () => select(sync.getSnapshot()));
}

/**
 * The sheet only. Unlike useSheetSnapshot(), it doesn't re-render when just the save status
 * changes ("Salvando…" → "Salvo"), which on a phone means a whole-sheet render per change.
 */
export function useSheet(): Sheet {
  const sync = useSync();
  return useSyncExternalStore(sync.subscribe, () => sync.getSnapshot().sheet);
}

/** Read and write one field of the sheet (re-renders only when this field changes). */
export function useField<T>(path: Path): [T, (value: T, delay?: number) => void] {
  const sync = useSync();
  const value = useSyncExternalStore(sync.subscribe, () => getAt(sync.getSnapshot().sheet, path));
  return [value as T, (v, delay) => sync.set(path, v, delay)];
}

export function useSheetActions() {
  const sync = useSync();
  return {
    set: (path: Path, value: unknown, delay = 0) => sync.set(path, value, delay),
    flush: () => sync.flush(),
  };
}

// Many components ask for the derived values of the same sheet in one render: compute once.
const derivedCache = new WeakMap<
  Sheet,
  { statuses: StatusDef[]; npc: boolean; derived: Derived }
>();

/** True on one of the GM's NPC sheets (no Energia, Sorte or social points; Grau set directly). */
export function useIsNpcSheet(): boolean {
  return useSheetSelect((s) => s.row?.kind === 'npc');
}

/** Fields only the GM may change (level, EXP): the reason to show players, or undefined. */
export function useGmOnlyLock(): string | undefined {
  return useAuth().profile?.role === 'gm' ? undefined : 'Só o mestre altera este valor.';
}

function derivedOf(sheet: Sheet, statuses: StatusDef[], npc: boolean): Derived {
  const hit = derivedCache.get(sheet);
  if (hit && hit.statuses === statuses && hit.npc === npc) return hit.derived;
  const derived = derive(sheet, statuses, { npc });
  derivedCache.set(sheet, { statuses, npc, derived });
  return derived;
}

/** Computed values for the current sheet, including the table's custom statuses. */
export function useDerived(): Derived {
  const sheet = useSheet();
  const npc = useIsNpcSheet();
  const { statuses } = useGameLists();
  return derivedOf(sheet, statuses, npc);
}

/** One piece of the derived values; re-renders only when it changes (compare with Object.is). */
export function useDerivedSelect<T>(select: (d: Derived) => T): T {
  const sync = useSync();
  const { statuses } = useGameLists();
  return useSyncExternalStore(sync.subscribe, () => {
    const snap = sync.getSnapshot();
    return select(derivedOf(snap.sheet, statuses, snap.row?.kind === 'npc'));
  });
}
