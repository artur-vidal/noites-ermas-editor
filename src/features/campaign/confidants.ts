import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

/** One party-wide confidant per Major Arcana (0–21). Only the GM can change them (RLS). */
export interface Confidant {
  arcana: number;
  nome: string;
  rank: number | null;
  updated_at: string;
}

/** Merge rows, keeping whichever version of each Arcana is newest (loads can arrive late). */
export function mergeNewest(prev: Confidant[] | null, incoming: Confidant[]): Confidant[] {
  if (!prev) return incoming;
  const byArcana = new Map(prev.map((c) => [c.arcana, c]));
  for (const row of incoming) {
    const cur = byArcana.get(row.arcana);
    if (!cur || Date.parse(row.updated_at) >= Date.parse(cur.updated_at)) {
      byArcana.set(row.arcana, row);
    }
  }
  return [...byArcana.values()].sort((a, b) => a.arcana - b.arcana);
}

/** Loads the shared confidants and keeps them live via Realtime. */
export function useConfidants(): { confidants: Confidant[] | null; error: string | null } {
  const [confidants, setConfidants] = useState<Confidant[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;

    const load = () =>
      client
        .from('confidants')
        .select('arcana, nome, rank, updated_at')
        .order('arcana')
        .then(({ data, error: err }) => {
          if (cancelled) return;
          if (err) setError(err.message);
          else setConfidants((prev) => mergeNewest(prev, data as Confidant[]));
        });

    const channel = client
      .channel('confidants')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'confidants' },
        (payload) => {
          const row = payload.new as Confidant;
          setConfidants((prev) => (prev ? mergeNewest(prev, [row]) : prev));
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

  return { confidants, error };
}

export type ConfidantChanges = Partial<Pick<Confidant, 'nome' | 'rank'>>;

/** GM only. Throws with a readable message on failure. */
export async function updateConfidant(arcana: number, changes: ConfidantChanges): Promise<void> {
  if (!supabase) throw new Error('Servidor não configurado');
  const { error } = await supabase.from('confidants').update(changes).eq('arcana', arcana);
  if (error) throw new Error(error.message);
}
