import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../app/auth/context';
import { GameListsContext } from './gameListsContext';
import { mergeLists, type ListItemRow } from './gameLists';

const COLUMNS = 'id, kind, key, custom, hidden, data, updated_at';

/** Loads the GM's list changes once logged in and keeps them live. */
export function GameListsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [rows, setRows] = useState<ListItemRow[]>([]);
  const [reloads, setReloads] = useState(0);
  const reload = useCallback(() => setReloads((n) => n + 1), []);

  useEffect(() => {
    const client = supabase;
    if (!client || !session) return;
    let cancelled = false;

    const load = () =>
      client
        .from('list_items')
        .select(COLUMNS)
        .then(({ data }) => {
          if (!cancelled && data) setRows(data as ListItemRow[]);
        });

    const channel = client
      .channel('list_items')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'list_items' }, () => {
        void load();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void load();
      });

    void load();
    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [session, reloads]);

  const value = useMemo(
    () => ({ lists: mergeLists(rows), rows, patchRows: setRows, reload }),
    [rows, reload],
  );
  return <GameListsContext.Provider value={value}>{children}</GameListsContext.Provider>;
}
