import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

/**
 * The party's confidants: one shared list (at most one per Major Arcana, 0–21), and each
 * character's own bond rank (0–100) with each of them. Everyone reads the list; players read
 * their own characters' bonds; only the GM changes either (RLS).
 */
export interface Confidant {
  id: string;
  arcana: number;
  nome: string;
  updated_at: string;
}

/** A character's bond with the confidant of an Arcana. No row = rank 0. */
export interface Bond {
  id: string;
  character_id: string;
  arcana: number;
  rank: number;
  updated_at: string;
}

export const RANK_MAX = 100;

type Row = { id: string; updated_at: string };

/** Merge rows by id, keeping whichever version of each row is newest (loads can arrive late). */
export function mergeNewest<T extends Row>(
  prev: T[] | null,
  incoming: T[],
  order: (a: T, b: T) => number,
): T[] {
  if (!prev) return [...incoming].sort(order);
  const byId = new Map(prev.map((c) => [c.id, c]));
  for (const row of incoming) {
    const cur = byId.get(row.id);
    if (!cur || Date.parse(row.updated_at) >= Date.parse(cur.updated_at)) byId.set(row.id, row);
  }
  return [...byId.values()].sort(order);
}

/** A fresh load decides which rows exist; rows seen live since then keep their newer version. */
export function mergeLoad<T extends Row>(
  prev: T[] | null,
  loaded: T[],
  order: (a: T, b: T) => number,
): T[] {
  const ids = new Set(loaded.map((r) => r.id));
  return mergeNewest(prev?.filter((r) => ids.has(r.id)) ?? null, loaded, order);
}

export const byArcana = (a: { arcana: number }, b: { arcana: number }) => a.arcana - b.arcana;
const byBond = (a: Bond, b: Bond) =>
  a.character_id === b.character_id
    ? a.arcana - b.arcana
    : a.character_id.localeCompare(b.character_id);

/** The first Arcana without a confidant yet (null when all 22 are taken). */
export function freeArcana(list: Confidant[]): number | null {
  const taken = new Set(list.map((r) => r.arcana));
  for (let i = 0; i <= 21; i++) if (!taken.has(i)) return i;
  return null;
}

/** A character's rank with the confidant of an Arcana (0 without a bond row). */
export function rankOf(bonds: Bond[], characterId: string, arcana: number): number {
  return bonds.find((b) => b.character_id === characterId && b.arcana === arcana)?.rank ?? 0;
}

const CONFIDANT_COLUMNS = 'id, arcana, nome, updated_at';
const BOND_COLUMNS = 'id, character_id, arcana, rank, updated_at';

/** A table kept live: loaded, then merged with realtime changes. */
function useLiveTable<T extends Row>(
  table: string,
  columns: string,
  order: (a: T, b: T) => number,
) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;

    const load = () =>
      client
        .from(table)
        .select(columns)
        .then(({ data, error: err }) => {
          if (cancelled) return;
          if (err) setError(err.message);
          else setRows((prev) => mergeLoad(prev, data as unknown as T[], order));
        });

    const channel = client
      .channel(`live-${table}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const id = (payload.old as Partial<T>).id;
          setRows((prev) => prev?.filter((r) => r.id !== id) ?? prev);
        } else {
          const row = payload.new as T;
          setRows((prev) => (prev ? mergeNewest(prev, [row], order) : prev));
        }
      })
      .subscribe((status) => {
        // Reload once the live connection is ready (and after every reconnect), so changes
        // made between the first load and the subscription aren't missed.
        if (status === 'SUBSCRIBED') void load();
      });

    void load();
    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [table, columns, order]);

  /** Show a row just added or changed, before the live update arrives. */
  const put = useCallback((row: T) => setRows((prev) => mergeNewest(prev, [row], order)), [order]);
  const drop = useCallback(
    (id: string) => setRows((prev) => prev?.filter((r) => r.id !== id) ?? prev),
    [],
  );
  return { rows, error, put, drop, setRows };
}

/** The shared list and the bonds the user can read (the GM: all; a player: her own), live. */
export function useConfidants() {
  const list = useLiveTable<Confidant>('confidants', CONFIDANT_COLUMNS, byArcana);
  const bonds = useLiveTable<Bond>('character_confidants', BOND_COLUMNS, byBond);
  const { setRows: setBonds } = bonds;

  // Moving or removing a confidant cascades to the bonds in the database; mirror it here.
  const moveBonds = useCallback(
    (from: number, to: number | null) =>
      setBonds(
        (prev) =>
          prev &&
          (to === null
            ? prev.filter((b) => b.arcana !== from)
            : prev.map((b) => (b.arcana === from ? { ...b, arcana: to } : b))),
      ),
    [setBonds],
  );

  return {
    confidants: list.rows,
    bonds: bonds.rows,
    error: list.error ?? bonds.error,
    putConfidant: list.put,
    dropConfidant: list.drop,
    putBond: bonds.put,
    moveBonds,
  };
}

export type ConfidantChanges = Partial<Pick<Confidant, 'arcana' | 'nome'>>;

const readable = (message: string) =>
  message.includes('confidants_arcana_key') ? 'Já existe um confidente nesse arcano.' : message;

function client() {
  if (!supabase) throw new Error('Servidor não configurado');
  return supabase;
}

/** GM only. Throws with a readable message on failure. */
export async function addConfidant(arcana: number, nome: string): Promise<Confidant> {
  const { data, error } = await client()
    .from('confidants')
    .insert({ arcana, nome })
    .select(CONFIDANT_COLUMNS)
    .single();
  if (error) throw new Error(readable(error.message));
  return data as Confidant;
}

/** GM only. Throws with a readable message on failure. */
export async function updateConfidant(id: string, changes: ConfidantChanges): Promise<void> {
  const { error } = await client().from('confidants').update(changes).eq('id', id);
  if (error) throw new Error(readable(error.message));
}

/** GM only. The bonds with it go too. */
export async function removeConfidant(id: string): Promise<void> {
  const { error } = await client().from('confidants').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** GM only: a character's rank with the confidant of an Arcana (creates the bond if needed). */
export async function setBond(characterId: string, arcana: number, rank: number): Promise<Bond> {
  const { data, error } = await client()
    .from('character_confidants')
    .upsert({ character_id: characterId, arcana, rank }, { onConflict: 'character_id,arcana' })
    .select(BOND_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data as Bond;
}
