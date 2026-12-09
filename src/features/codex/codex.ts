import { useEffect, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import { shrink } from '../sheet/images';

/** An NPC of the campaign. `arcana` is 0–21 (optional); `confidente` makes it that Arcana's Confidant. */
export interface Npc {
  id: string;
  nome: string;
  grupo: string;
  arcana: number | null;
  confidente: boolean;
  retrato: string | null;
  descricao: string;
  oculto: boolean;
  updated_at: string;
}

export type NpcChanges = Partial<Omit<Npc, 'id' | 'updated_at'>>;

const COLUMNS = 'id, nome, grupo, arcana, confidente, retrato, descricao, oculto, updated_at';
const BUCKET = 'npc-images';

/** All NPCs this user may see (the GM: all; players: revealed ones), kept live. */
export function useNpcs() {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const hasProfile = profile !== null;
  const [npcs, setNpcs] = useState<Npc[] | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId || !hasProfile) return;
    let cancelled = false;
    const load = () =>
      client
        .from('npcs')
        .select(COLUMNS)
        .order('nome')
        .then(({ data }) => {
          if (!cancelled && data) setNpcs(data as Npc[]);
        });
    const channel = client
      .channel('npcs')
      // Every NPC change bumps codex_state.rev (also when an NPC gets hidden, which players
      // would never hear about from the npcs table itself).
      .on('postgres_changes', { event: '*', schema: 'public', table: 'codex_state' }, () => {
        void load();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void load();
      });
    void load();
    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [userId, hasProfile]);

  return { npcs, setNpcs };
}

/** "Escola", "Metaverso"… for the group filter and suggestions. */
export function groupsOf(npcs: Npc[]): string[] {
  return [...new Set(npcs.map((n) => n.grupo.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );
}

export function filterNpcs(
  npcs: Npc[],
  f: { q: string; grupo: string; soConfidentes: boolean },
): Npc[] {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = fold(f.q.trim());
  return npcs.filter(
    (n) =>
      (!q || fold(`${n.nome} ${n.grupo} ${n.descricao}`).includes(q)) &&
      (!f.grupo || n.grupo === f.grupo) &&
      (!f.soConfidentes || n.confidente),
  );
}

function message(err: { message: string; code?: string } | null): string | null {
  if (!err) return null;
  if (err.code === '23505') return 'Essa Arcana já tem um Confidente.';
  return err.message;
}

export async function createNpc(nome: string): Promise<Npc> {
  if (!supabase) throw new Error('Sem conexão');
  const { data, error } = await supabase.from('npcs').insert({ nome }).select(COLUMNS).single();
  if (error || !data) throw new Error(message(error) ?? 'Erro ao criar');
  return data as Npc;
}

export async function updateNpc(id: string, changes: NpcChanges): Promise<string | null> {
  if (!supabase) return 'Sem conexão';
  const { error } = await supabase.from('npcs').update(changes).eq('id', id);
  return message(error);
}

export async function deleteNpc(npc: Npc): Promise<void> {
  if (!supabase) return;
  if (npc.retrato) await supabase.storage.from(BUCKET).remove([npc.retrato]);
  await supabase.from('npcs').delete().eq('id', npc.id);
}

export async function loadSecret(id: string): Promise<string> {
  if (!supabase) return '';
  const { data } = await supabase
    .from('npc_secrets')
    .select('notas')
    .eq('npc_id', id)
    .maybeSingle();
  return (data as { notas: string } | null)?.notas ?? '';
}

export async function saveSecret(id: string, notas: string): Promise<string | null> {
  if (!supabase) return 'Sem conexão';
  const { error } = await supabase
    .from('npc_secrets')
    .upsert({ npc_id: id, notas, updated_at: new Date().toISOString() });
  return error?.message ?? null;
}

/** Uploads a portrait (shrunk to WebP) and returns its storage path. */
export async function uploadPortrait(npcId: string, file: File): Promise<string> {
  if (!supabase) throw new Error('Sem conexão');
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem');
  const path = `${npcId}/retrato-${Date.now()}.webp`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, await shrink(file), { contentType: 'image/webp', upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

export async function removePortrait(path: string): Promise<void> {
  await supabase?.storage.from(BUCKET).remove([path]);
}

/** Signed URL for a portrait (the bucket is private). */
export function usePortraitUrl(path: string | null): string | null {
  const [state, setState] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    if (!path || !supabase) return;
    let cancelled = false;
    void supabase.storage
      .from(BUCKET)
      .createSignedUrl(path, 60 * 60)
      .then(({ data }) => {
        if (!cancelled && data) setState({ path, url: data.signedUrl });
      });
    return () => {
      cancelled = true;
    };
  }, [path]);
  return path && state?.path === path ? state.url : null;
}
