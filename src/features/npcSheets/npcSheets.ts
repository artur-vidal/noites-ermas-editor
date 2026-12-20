import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { ARCANAS } from '../sheet/schema';

/**
 * The GM's NPC sheets: `characters` rows with kind 'npc', owned by the GM and never readable
 * by players (RLS). Each may be linked to one NPC of the codex.
 */
export interface NpcSheet {
  id: string;
  name: string;
  npc_id: string | null;
  updated_at: string;
  /** Read straight from the sheet, so the list never downloads whole sheets. */
  classe: string | null;
  nivel: string | null;
}

const COLUMNS =
  'id, name, npc_id, updated_at, classe:data->ficha->identidade->>classe, nivel:data->ficha->identidade->>nivel';

function client() {
  if (!supabase) throw new Error('Servidor não configurado');
  return supabase;
}

/** All NPC sheets (GM only), loaded when the page opens; `reload` after a change. */
export function useNpcSheets() {
  const [sheets, setSheets] = useState<NpcSheet[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase
      .from('characters')
      .select(COLUMNS)
      .eq('kind', 'npc')
      .order('name');
    if (err) setError(err.message);
    else {
      setError(null);
      setSheets(data as unknown as NpcSheet[]);
    }
  }, []);

  useEffect(() => {
    // Loading on mount is the point of this effect; the state it sets comes from the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  return { sheets, error, reload };
}

/** A new NPC sheet: its name (and Arcana, when linked to a codex NPC that has one). */
export async function createNpcSheet(input: {
  nome: string;
  npcId?: string | null;
  arcana?: number | null;
}): Promise<string> {
  const c = client();
  const { data: auth } = await c.auth.getUser();
  if (!auth.user) throw new Error('Sessão expirada');
  const nome = input.nome.trim().slice(0, 80) || 'Novo NPC';
  const arcana = typeof input.arcana === 'number' ? (ARCANAS[input.arcana] ?? '') : '';
  const { data, error } = await c
    .from('characters')
    .insert({
      owner_id: auth.user.id,
      kind: 'npc',
      npc_id: input.npcId ?? null,
      name: nome,
      data: { ficha: { identidade: { personagem: nome, arcana, nivel: 1 } } },
    })
    .select('id')
    .single();
  if (error) {
    throw new Error(error.code === '23505' ? 'Esse NPC já tem uma ficha.' : error.message);
  }
  return (data as { id: string }).id;
}

/** Links an NPC sheet to a codex NPC (or unlinks it with null). */
export async function linkNpcSheet(sheetId: string, npcId: string | null): Promise<void> {
  const { error } = await client()
    .from('characters')
    .update({ npc_id: npcId })
    .eq('id', sheetId)
    .eq('kind', 'npc');
  if (error) {
    throw new Error(error.code === '23505' ? 'Esse NPC já tem uma ficha.' : error.message);
  }
}

/** Deletes an NPC sheet and its images (portrait, Persona art). */
export async function deleteNpcSheet(sheetId: string): Promise<void> {
  const c = client();
  const { data: files } = await c.storage.from('sheet-images').list(sheetId, { limit: 1000 });
  const paths = (files ?? []).map((f) => `${sheetId}/${f.name}`);
  if (paths.length) await c.storage.from('sheet-images').remove(paths);
  const { error } = await c.from('characters').delete().eq('id', sheetId).eq('kind', 'npc');
  if (error) throw new Error(error.message);
}

/** The id of the NPC sheet linked to a codex NPC: undefined while loading, null if none. */
export function useSheetOfNpc(npcId: string): string | null | undefined {
  const [found, setFound] = useState<{ npc: string; sheet: string | null } | null>(null);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase
      .from('characters')
      .select('id')
      .eq('npc_id', npcId)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setFound({ npc: npcId, sheet: (data as { id: string } | null)?.id ?? null });
      });
    return () => {
      alive = false;
    };
  }, [npcId]);
  return found && found.npc === npcId ? found.sheet : undefined;
}
