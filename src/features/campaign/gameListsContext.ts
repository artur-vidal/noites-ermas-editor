import { createContext, useContext } from 'react';
import { supabase } from '../../lib/supabase';
import { BOOK_LISTS, type GameLists, type ListItemRow } from './gameLists';

export const GameListsContext = createContext<{ lists: GameLists; rows: ListItemRow[] }>({
  lists: BOOK_LISTS,
  rows: [],
});

/** Book lists merged with the GM's additions/hidden items. */
export function useGameLists(): GameLists {
  return useContext(GameListsContext).lists;
}

export function useListRows(): ListItemRow[] {
  return useContext(GameListsContext).rows;
}

function client() {
  if (!supabase) throw new Error('Servidor não configurado');
  return supabase;
}

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

/** GM only (enforced by RLS). */
export const listsApi = {
  async addCustom(kind: ListItemRow['kind'], key: string, data: Record<string, unknown>) {
    const { error } = await client().from('list_items').insert({ kind, key, custom: true, data });
    if (error?.code === '23505') throw new Error('Já existe um item com esse nome.');
    fail(error);
  },
  async updateCustom(id: string, data: Record<string, unknown>) {
    fail((await client().from('list_items').update({ data }).eq('id', id)).error);
  },
  async removeCustom(id: string) {
    fail((await client().from('list_items').delete().eq('id', id)).error);
  },
  /** Hide or show a book item (or a custom one). */
  async setHidden(kind: ListItemRow['kind'], key: string, custom: boolean, hidden: boolean) {
    if (custom) {
      fail((await client().from('list_items').update({ hidden }).match({ kind, key })).error);
      return;
    }
    if (hidden) {
      fail(
        (
          await client()
            .from('list_items')
            .upsert({ kind, key, custom: false, hidden: true }, { onConflict: 'kind,key' })
        ).error,
      );
    } else {
      fail((await client().from('list_items').delete().match({ kind, key, custom: false })).error);
    }
  },
};
