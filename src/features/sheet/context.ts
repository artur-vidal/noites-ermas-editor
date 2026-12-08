import { createContext, useContext, useSyncExternalStore } from 'react';
import type { SheetSnapshot, SheetSync } from './sync';
import { useGameLists } from '../campaign/gameListsContext';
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

/** Read and write one field of the sheet. */
export function useField<T>(path: Path): [T, (value: T, delay?: number) => void] {
  const sync = useSync();
  const { sheet } = useSyncExternalStore(sync.subscribe, sync.getSnapshot);
  return [getAt(sheet, path) as T, (value, delay) => sync.set(path, value, delay)];
}

export function useSheetActions() {
  const sync = useSync();
  return {
    set: (path: Path, value: unknown, delay = 0) => sync.set(path, value, delay),
    flush: () => sync.flush(),
  };
}

/** Computed values for the current sheet, including the table's custom statuses. */
export function useDerived(): Derived {
  const { sheet } = useSheetSnapshot();
  const { statuses } = useGameLists();
  return derive(sheet, statuses);
}
