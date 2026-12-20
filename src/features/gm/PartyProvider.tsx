import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import { subscribeThenLoad } from '../../lib/realtime';
import { supabase } from '../../lib/supabase';
import { getAt, setAt } from '../sheet/path';
import type { SheetChange } from '../sheet/sync';
import {
  PartyContext,
  type PartyProfile,
  type PartyRow,
  type PartyState,
  type PartyValue,
} from './useParty';

const COLUMNS = 'id, name, owner_id, data, version, updated_at';

/** What the database broadcasts on the GM's `party` topic. */
type PartyMessage =
  (SheetChange & { id: string; op?: undefined }) | { id: string; op: 'insert' | 'delete' };

/** The listing name follows the sheet's character name (as patch_character does). */
function nameOf(data: unknown, fallback: string): string {
  const v = getAt(data, ['ficha', 'identidade', 'personagem']);
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : fallback;
}

const EMPTY: PartyState = { rows: null, profiles: {}, error: null };

/** Holds the GM's party for the session (see useParty). */
export function PartyProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // Who asked for the party: a new account starts from nothing.
  const [startedFor, setStartedFor] = useState<string | null>(null);
  const [state, setState] = useState<PartyState & { for: string | null }>({
    ...EMPTY,
    for: null,
  });
  const started = startedFor !== null && startedFor === userId;

  const start = useCallback(() => {
    if (userId) setStartedFor(userId);
  }, [userId]);

  useEffect(() => {
    const client = supabase;
    if (!client || !started || !userId) return;
    let cancelled = false;
    const owner = userId;
    /** This subscription's copy of the rows (decisions are made on it, then published). */
    let rows: PartyRow[] | null = null;
    /** Messages that arrive while the whole party is loading wait for it (then replay). */
    let queued: PartyMessage[] | null = null;
    const publish = (patch: Partial<PartyState>) =>
      setState((s) => ({ ...(s.for === owner ? s : { ...EMPTY, for: owner }), ...patch }));

    const loadAll = async () => {
      queued ??= [];
      const [chars, profs] = await Promise.all([
        // The players' sheets only: the GM's NPC sheets have their own page.
        client.from('characters').select(COLUMNS).eq('kind', 'pc').order('created_at'),
        client.from('profiles').select('id, username, display_name'),
      ]);
      if (cancelled) return;
      if (!chars.error) rows = chars.data as PartyRow[];
      publish({
        error: chars.error ? chars.error.message : null,
        rows,
        ...(profs.data
          ? {
              profiles: Object.fromEntries((profs.data as PartyProfile[]).map((p) => [p.id, p])),
            }
          : {}),
      });
      const replay = queued ?? [];
      queued = null;
      for (const m of replay) onMessage(m);
    };

    const loadOne = async (id: string) => {
      const { data } = await client
        .from('characters')
        .select(COLUMNS)
        .eq('id', id)
        .eq('kind', 'pc')
        .maybeSingle();
      if (cancelled || !data || !rows) return;
      const row = data as PartyRow;
      rows = rows.map((r) => (r.id === row.id && row.version >= r.version ? row : r));
      publish({ rows });
    };

    const onMessage = (m: PartyMessage) => {
      if (m.op) {
        void loadAll(); // a sheet created or deleted: rare, just reload
        return;
      }
      if (queued) {
        queued.push(m);
        return;
      }
      if (!rows) return;
      const row = rows.find((r) => r.id === m.id);
      if (!row) return void loadAll();
      if (m.version <= row.version) return; // already have it
      if (m.reload || !m.patches || m.version !== row.version + 1) return void loadOne(m.id);
      let data = row.data;
      for (const p of m.patches) data = setAt(data, p.path, p.value);
      const next = { ...row, data, version: m.version, name: nameOf(data, row.name) };
      rows = rows.map((r) => (r.id === row.id ? next : r));
      publish({ rows });
    };

    const channel = client
      .channel('party', { config: { private: true } })
      .on('broadcast', { event: 'change' }, ({ payload }) => onMessage(payload as PartyMessage));
    const stop = subscribeThenLoad(channel, () => void loadAll());
    return () => {
      cancelled = true;
      stop();
      void client.removeChannel(channel);
    };
  }, [started, userId]);

  const value = useMemo<PartyValue>(() => {
    const own = state.for === userId ? state : EMPTY;
    return { rows: own.rows, profiles: own.profiles, error: own.error, start };
  }, [state, userId, start]);

  return <PartyContext.Provider value={value}>{children}</PartyContext.Provider>;
}
