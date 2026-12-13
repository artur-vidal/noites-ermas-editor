import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

/**
 * The party's confidants: one shared list (at most one per Major Arcana, 0–21), each with the
 * party's bond rank (0–100). Everyone reads it; only the GM changes it (RLS).
 */
export interface Confidant {
  id: string;
  arcana: number;
  nome: string;
  rank: number;
  updated_at: string;
}

export const RANK_MAX = 100;

const order = (a: Confidant, b: Confidant) => a.arcana - b.arcana;

/** Merge rows by id, keeping whichever version of each row is newest (loads can arrive late). */
export function mergeNewest(prev: Confidant[] | null, incoming: Confidant[]): Confidant[] {
  if (!prev) return [...incoming].sort(order);
  const byId = new Map(prev.map((c) => [c.id, c]));
  for (const row of incoming) {
    const cur = byId.get(row.id);
    if (!cur || Date.parse(row.updated_at) >= Date.parse(cur.updated_at)) byId.set(row.id, row);
  }
  return [...byId.values()].sort(order);
}

/** A fresh load decides which rows exist; rows seen live since then keep their newer version. */
export function mergeLoad(prev: Confidant[] | null, loaded: Confidant[]): Confidant[] {
  const ids = new Set(loaded.map((r) => r.id));
  return mergeNewest(prev?.filter((r) => ids.has(r.id)) ?? null, loaded);
}

/** The first Arcana without a confidant yet (null when all 22 are taken). */
export function freeArcana(list: Confidant[]): number | null {
  const taken = new Set(list.map((r) => r.arcana));
  for (let i = 0; i <= 21; i++) if (!taken.has(i)) return i;
  return null;
}

const COLUMNS = 'id, arcana, nome, rank, updated_at';

/** The party's confidants, kept live. */
export function useConfidants() {
  const [confidants, setConfidants] = useState<Confidant[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;

    const load = () =>
      client
        .from('confidants')
        .select(COLUMNS)
        .then(({ data, error: err }) => {
          if (cancelled) return;
          if (err) setError(err.message);
          else setConfidants((prev) => mergeLoad(prev, data as Confidant[]));
        });

    const channel = client
      .channel('confidants')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'confidants' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const id = (payload.old as Partial<Confidant>).id;
          setConfidants((prev) => prev?.filter((r) => r.id !== id) ?? prev);
        } else {
          const row = payload.new as Confidant;
          setConfidants((prev) => (prev ? mergeNewest(prev, [row]) : prev));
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
  }, []);

  /** Show a row the GM just added or changed, before the live update arrives. */
  const put = useCallback(
    (row: Confidant) => setConfidants((prev) => mergeNewest(prev, [row])),
    [],
  );
  const drop = useCallback(
    (id: string) => setConfidants((prev) => prev?.filter((r) => r.id !== id) ?? prev),
    [],
  );

  return { confidants, error, put, drop };
}

export type ConfidantChanges = Partial<Pick<Confidant, 'arcana' | 'nome' | 'rank'>>;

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
    .select(COLUMNS)
    .single();
  if (error) throw new Error(readable(error.message));
  return data as Confidant;
}

/** GM only. Throws with a readable message on failure. */
export async function updateConfidant(id: string, changes: ConfidantChanges): Promise<void> {
  const { error } = await client().from('confidants').update(changes).eq('id', id);
  if (error) throw new Error(readable(error.message));
}

/** GM only. */
export async function removeConfidant(id: string): Promise<void> {
  const { error } = await client().from('confidants').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
