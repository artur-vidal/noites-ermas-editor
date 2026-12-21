import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { ARCANAS } from '../sheet/schema';

/**
 * The GM's NPC sheets: `characters` rows with kind 'npc', owned by the GM and never readable
 * by players (RLS). One sheet can serve several NPCs of the codex; each NPC uses at most one
 * sheet (the links live in `npc_sheet_links`, GM only).
 */
export interface NpcSheet {
  id: string;
  name: string;
  /** The codex NPCs that use this sheet. */
  npc_ids: string[];
  updated_at: string;
  /** Read straight from the sheet, so the list never downloads whole sheets. */
  classe: string | null;
  nivel: string | null;
}

const COLUMNS =
  'id, name, updated_at, classe:data->ficha->identidade->>classe, nivel:data->ficha->identidade->>nivel, links:npc_sheet_links(npc_id)';

type SheetRow = Omit<NpcSheet, 'npc_ids'> & { links: { npc_id: string }[] | null };

function client() {
  if (!supabase) throw new Error('Servidor não configurado');
  return supabase;
}

/** The sheet a codex NPC uses, if any. */
export function sheetOfNpc(sheets: NpcSheet[], npcId: string): NpcSheet | undefined {
  return sheets.find((s) => s.npc_ids.includes(npcId));
}

/** The list after `npcId` moves to `sheetId` (null: to no sheet). Used for instant feedback. */
export function moveNpc(sheets: NpcSheet[], npcId: string, sheetId: string | null): NpcSheet[] {
  return sheets.map((s) => {
    const has = s.npc_ids.includes(npcId);
    if (s.id === sheetId) return has ? s : { ...s, npc_ids: [...s.npc_ids, npcId] };
    return has ? { ...s, npc_ids: s.npc_ids.filter((id) => id !== npcId) } : s;
  });
}

/**
 * All NPC sheets (GM only), loaded when the page opens; `reload` after a change. `enabled`
 * false skips the load (a player on a page the GM shares).
 */
export function useNpcSheets(enabled = true) {
  const [sheets, setSheets] = useState<NpcSheet[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!supabase || !enabled) return;
    const { data, error: err } = await supabase
      .from('characters')
      .select(COLUMNS)
      .eq('kind', 'npc')
      .order('name');
    if (err) setError(err.message);
    else {
      setError(null);
      setSheets(
        (data as unknown as SheetRow[]).map(({ links, ...s }) => ({
          ...s,
          npc_ids: (links ?? []).map((l) => l.npc_id),
        })),
      );
    }
  }, [enabled]);

  useEffect(() => {
    // Loading on mount is the point of this effect; the state it sets comes from the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  return { sheets, setSheets, error, reload };
}

/** A new NPC sheet: its name (and Arcana, when made for a codex NPC that has one). */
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
      name: nome,
      data: { ficha: { identidade: { personagem: nome, arcana, nivel: 1 } } },
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  const id = (data as { id: string }).id;
  if (input.npcId) await setSheetOfNpc(input.npcId, id);
  return id;
}

/** The sheet a codex NPC uses (null: none). Another NPC may use the same sheet. */
export async function setSheetOfNpc(npcId: string, sheetId: string | null): Promise<void> {
  const links = client().from('npc_sheet_links');
  const { error } = sheetId
    ? await links.upsert({ npc_id: npcId, character_id: sheetId }, { onConflict: 'npc_id' })
    : await links.delete().eq('npc_id', npcId);
  if (error) throw new Error(error.message);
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

/** The codex NPCs that use a sheet (ids): undefined while loading or with no sheet. */
export function useNpcsOfSheet(sheetId: string | null): string[] | undefined {
  const [found, setFound] = useState<{ sheet: string; npcs: string[] } | null>(null);
  useEffect(() => {
    if (!supabase || !sheetId) return;
    let alive = true;
    void supabase
      .from('npc_sheet_links')
      .select('npc_id')
      .eq('character_id', sheetId)
      .order('created_at')
      .then(({ data }) => {
        const npcs = ((data ?? []) as { npc_id: string }[]).map((l) => l.npc_id);
        if (alive) setFound({ sheet: sheetId, npcs });
      });
    return () => {
      alive = false;
    };
  }, [sheetId]);
  return sheetId && found?.sheet === sheetId ? found.npcs : undefined;
}
