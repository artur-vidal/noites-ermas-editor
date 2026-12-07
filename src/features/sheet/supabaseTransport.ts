import type { SupabaseClient } from '@supabase/supabase-js';
import type { CharacterRow, Transport } from './sync';

const COLUMNS = 'id, owner_id, name, data, version, updated_by';

export function supabaseTransport(client: SupabaseClient): Transport {
  return {
    async load(id) {
      const { data, error } = await client
        .from('characters')
        .select(COLUMNS)
        .eq('id', id)
        .single<CharacterRow>();
      if (error) throw new Error(error.message);
      return data;
    },

    async patch(id, patches) {
      const { data, error } = await client.rpc('patch_character', {
        p_id: id,
        p_patches: patches,
      });
      if (error) throw new Error(error.message);
      return data as number;
    },

    subscribe(id, onRow, onReconnect) {
      let wasConnected = false;
      const channel = client
        .channel(`character:${id}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'characters', filter: `id=eq.${id}` },
          (payload) => onRow(payload.new as CharacterRow),
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            // Catch up on anything missed while disconnected.
            if (wasConnected) onReconnect();
            wasConnected = true;
          }
        });
      return () => void client.removeChannel(channel);
    },
  };
}
