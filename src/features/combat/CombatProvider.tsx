import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import type { CombatEntry, CombatState } from './combat';
import { CombatContext, type CombatContextValue } from './combatContext';

const STATE_COLUMNS = 'active, round, turn, public_order, started_at, updated_at';
const ENTRY_COLUMNS =
  'id, kind, character_id, name, init, agi, tie, hp, hp_max, hidden, defeated, data, created_at';

/** Keeps the combat state live for everyone, and the full entries for the GM. */
export function CombatProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  // Depend on who is logged in, not on the session object (replaced on every token refresh).
  const userId = session?.user.id;
  const isGm = profile?.role === 'gm';
  const hasProfile = profile !== null;
  const [state, setState] = useState<CombatState | null>(null);
  const [entries, setEntries] = useState<CombatEntry[]>([]);
  const [myCharacterIds, setMine] = useState<string[]>([]);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId || !hasProfile) return;
    let cancelled = false;

    const loadState = () =>
      client
        .from('combat_state')
        .select(STATE_COLUMNS)
        .eq('id', 1)
        .maybeSingle()
        .then(({ data }) => {
          if (!cancelled && data) setState(data as CombatState);
        });
    const loadEntries = () =>
      isGm
        ? client
            .from('combat_entries')
            .select(ENTRY_COLUMNS)
            .then(({ data }) => {
              if (!cancelled && data) setEntries(data as CombatEntry[]);
            })
        : Promise.resolve();

    let channel = client
      .channel('combat')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'combat_state' }, (p) => {
        if (p.eventType !== 'DELETE') setState(p.new as CombatState);
      });
    if (isGm) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'combat_entries' },
        (p) => {
          if (p.eventType === 'DELETE') {
            const id = (p.old as { id?: string }).id;
            setEntries((l) => (id ? l.filter((e) => e.id !== id) : l));
          } else {
            const row = p.new as CombatEntry;
            setEntries((l) => [...l.filter((e) => e.id !== row.id), row]);
          }
        },
      );
    }
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void loadState();
        void loadEntries();
      }
    });

    void loadState();
    void loadEntries();
    if (!isGm) {
      // RLS returns only the player's own sheets.
      void client
        .from('characters')
        .select('id')
        .then(({ data }) => {
          if (!cancelled && data) setMine((data as { id: string }[]).map((c) => c.id));
        });
    }
    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [userId, isGm, hasProfile]);

  const patchEntries = useCallback(
    (fn: (l: CombatEntry[]) => CombatEntry[]) => setEntries((l) => fn(l)),
    [],
  );
  const patchState = useCallback(
    (fn: (s: CombatState | null) => CombatState | null) => setState((s) => fn(s)),
    [],
  );

  const value = useMemo<CombatContextValue>(
    () => ({ state, entries, patchEntries, patchState, myCharacterIds }),
    [state, entries, patchEntries, patchState, myCharacterIds],
  );
  return <CombatContext.Provider value={value}>{children}</CombatContext.Provider>;
}
