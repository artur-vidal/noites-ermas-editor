import type { SupabaseClient } from '@supabase/supabase-js';
import { PatchRejectedError, type CharacterRow, type SheetChange, type Transport } from './sync';

const COLUMNS = 'id, owner_id, name, data, version, updated_by, kind, npc_id';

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

    async loadVersion(id) {
      const { data, error } = await client
        .from('characters')
        .select('version')
        .eq('id', id)
        .single<{ version: number }>();
      if (error) throw new Error(error.message);
      return data.version;
    },

    async patch(id, patches) {
      const { data, error } = await client.rpc('patch_character', {
        p_id: id,
        p_patches: patches,
      });
      // Not allowed (42501) or refused as invalid/too large (22023): retrying won't help.
      if (error?.code === '42501' || error?.code === '22023') {
        throw new PatchRejectedError(error.message);
      }
      if (error) throw new Error(error.message);
      return data as number;
    },

    subscribe(id, onChange, onReconnect) {
      // The database broadcasts each save's batch on this private topic (owner and GM only).
      const channel = client
        .channel(`character:${id}`, { config: { private: true } })
        .on('broadcast', { event: 'change' }, ({ payload }) => onChange(payload as SheetChange))
        .subscribe((status) => {
          // Once the live connection is ready (and after every reconnect), check that nothing
          // was saved before it took effect.
          if (status === 'SUBSCRIBED') onReconnect();
        });
      return () => void client.removeChannel(channel);
    },
  };
}
