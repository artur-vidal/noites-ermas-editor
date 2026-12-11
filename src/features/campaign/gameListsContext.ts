import { createContext, useContext } from 'react';
import { supabase } from '../../lib/supabase';
import { BOOK_LISTS, type GameLists, type ListItemRow } from './gameLists';

export interface GameListsValue {
  lists: GameLists;
  rows: ListItemRow[];
  /** Change the rows locally right away (optimistic); the realtime reload replaces them. */
  patchRows: (fn: (rows: ListItemRow[]) => ListItemRow[]) => void;
  reload: () => void;
}

export const GameListsContext = createContext<GameListsValue>({
  lists: BOOK_LISTS,
  rows: [],
  patchRows: () => {},
  reload: () => {},
});

/** Book lists merged with the GM's additions/hidden items. */
export function useGameLists(): GameLists {
  return useContext(GameListsContext).lists;
}

export function useListRows(): ListItemRow[] {
  return useContext(GameListsContext).rows;
}

/** Hide/show a list item: shows at once, saves in the background, reverts if it fails. */
export function useSetHidden() {
  const { patchRows, reload } = useContext(GameListsContext);
  return async (kind: ListItemRow['kind'], key: string, custom: boolean, hidden: boolean) => {
    patchRows((rows) => applyHidden(rows, kind, key, custom, hidden));
    try {
      await listsApi.setHidden(kind, key, custom, hidden);
    } catch (e) {
      reload();
      throw e;
    }
  };
}

/** The rows as they will be after hiding/showing an item (mirrors listsApi.setHidden). */
export function applyHidden(
  rows: ListItemRow[],
  kind: ListItemRow['kind'],
  key: string,
  custom: boolean,
  hidden: boolean,
): ListItemRow[] {
  const match = (r: ListItemRow) => r.kind === kind && r.key === key && r.custom === custom;
  if (custom) return rows.map((r) => (match(r) ? { ...r, hidden } : r));
  const rest = rows.filter((r) => !match(r));
  if (!hidden) return rest;
  return [
    ...rest,
    {
      id: `local:${kind}:${key}`,
      kind,
      key,
      custom: false,
      hidden: true,
      data: {},
      updated_at: '',
    },
  ];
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
      // Keep the row: a book class may hold its description there.
      fail(
        (
          await client()
            .from('list_items')
            .update({ hidden: false })
            .match({ kind, key, custom: false })
        ).error,
      );
    }
  },
  /** Saves a class's long description (custom class: in its row; book class: in a book row). */
  async saveClassDescription(
    key: string,
    custom: boolean,
    rowId: string | undefined,
    rowData: Record<string, unknown>,
    desc: { frase: string; descricao: string; secoes: { titulo: string; texto: string }[] },
  ) {
    const data = { ...rowData, ...desc };
    if (rowId) {
      fail((await client().from('list_items').update({ data }).eq('id', rowId)).error);
      return;
    }
    fail(
      (
        await client()
          .from('list_items')
          .upsert({ kind: 'classe', key, custom, data }, { onConflict: 'kind,key' })
      ).error,
    );
  },
};
