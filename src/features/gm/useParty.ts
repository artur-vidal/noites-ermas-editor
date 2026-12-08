import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

export interface PartyRow {
  id: string;
  name: string;
  owner_id: string;
  data: unknown;
  version: number;
  updated_at: string;
}

export interface PartyProfile {
  id: string;
  username: string;
  display_name: string;
}

/** All characters (the GM sees every row via RLS) plus their owners, kept live. */
export function useParty() {
  const [rows, setRows] = useState<PartyRow[] | null>(null);
  const [profiles, setProfiles] = useState<Record<string, PartyProfile>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;

    const load = async () => {
      const [chars, profs] = await Promise.all([
        client
          .from('characters')
          .select('id, name, owner_id, data, version, updated_at')
          .order('created_at'),
        client.from('profiles').select('id, username, display_name'),
      ]);
      if (cancelled) return;
      if (chars.error) setError(chars.error.message);
      else setRows(chars.data as PartyRow[]);
      if (profs.data) {
        setProfiles(Object.fromEntries((profs.data as PartyProfile[]).map((p) => [p.id, p])));
      }
    };

    const channel = client
      .channel('party')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'characters' }, (payload) => {
        if (payload.eventType === 'UPDATE') {
          const row = payload.new as PartyRow;
          setRows(
            (prev) =>
              prev?.map((r) =>
                r.id === row.id && row.version >= r.version ? { ...r, ...row } : r,
              ) ?? prev,
          );
        } else {
          void load(); // inserts/deletes are rare: just reload
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void load();
      });

    void load();
    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, []);

  return { rows, profiles, error };
}
