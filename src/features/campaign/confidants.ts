import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

/**
 * A character's confidant: at most one per Major Arcana (0–21), with the bond rank (0–100).
 * Players read their own characters' confidants; only the GM changes them (RLS).
 */
export interface Confidant {
  id: string;
  character_id: string;
  arcana: number;
  nome: string;
  rank: number;
  updated_at: string;
}

export const RANK_MAX = 100;

const order = (a: Confidant, b: Confidant) =>
  a.character_id === b.character_id
    ? a.arcana - b.arcana
    : a.character_id.localeCompare(b.character_id);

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

/** The first Arcana this character has no confidant for yet (null when all 22 are taken). */
export function freeArcana(rows: Confidant[], characterId: string): number | null {
  const taken = new Set(rows.filter((r) => r.character_id === characterId).map((r) => r.arcana));
  for (let i = 0; i <= 21; i++) if (!taken.has(i)) return i;
  return null;
}

const COLUMNS = 'id, character_id, arcana, nome, rank, updated_at';

/** Every confidant the user can read (the GM: all; a player: her own), kept live. */
export function useConfidants() {
  const [confidants, setConfidants] = useState<Confidant[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;

    const load = () =>
      client
        .from('character_confidants')
        .select(COLUMNS)
        .then(({ data, error: err }) => {
          if (cancelled) return;
          if (err) setError(err.message);
          else setConfidants((prev) => mergeLoad(prev, data as Confidant[]));
        });

    const channel = client
      .channel('character-confidants')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'character_confidants' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as Partial<Confidant>).id;
            setConfidants((prev) => prev?.filter((r) => r.id !== id) ?? prev);
          } else {
            const row = payload.new as Confidant;
            setConfidants((prev) => (prev ? mergeNewest(prev, [row]) : prev));
          }
        },
      )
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
  message.includes('character_confidants_character_id_arcana_key')
    ? 'Esse personagem já tem um confidente nesse arcano.'
    : message;

function client() {
  if (!supabase) throw new Error('Servidor não configurado');
  return supabase;
}

/** GM only. Throws with a readable message on failure. */
export async function addConfidant(
  characterId: string,
  arcana: number,
  nome: string,
): Promise<Confidant> {
  const { data, error } = await client()
    .from('character_confidants')
    .insert({ character_id: characterId, arcana, nome })
    .select(COLUMNS)
    .single();
  if (error) throw new Error(readable(error.message));
  return data as Confidant;
}

/** GM only. Throws with a readable message on failure. */
export async function updateConfidant(id: string, changes: ConfidantChanges): Promise<void> {
  const { error } = await client().from('character_confidants').update(changes).eq('id', id);
  if (error) throw new Error(readable(error.message));
}

/** GM only. */
export async function removeConfidant(id: string): Promise<void> {
  const { error } = await client().from('character_confidants').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
