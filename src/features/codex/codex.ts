import { useEffect, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import { subscribeThenLoad } from '../../lib/realtime';
import { createThumbFor, IMMUTABLE_CACHE, thumbPathFor, useSignedUrl } from '../../lib/signedUrls';
import { shrink, thumbnail } from '../sheet/images';

/** An NPC of the campaign. `arcana` is 0–21 (optional); `confidente` makes it that Arcana's Confidant. */
export interface Npc {
  id: string;
  nome: string;
  /** The groups it belongs to ("Escola", "Clube de Teatro"…), in the GM's order. */
  grupos: string[];
  arcana: number | null;
  confidente: boolean;
  retrato: string | null;
  /** Small copy for lists (null for portraits uploaded before thumbnails existed). */
  retrato_thumb: string | null;
  descricao: string;
  oculto: boolean;
  updated_at: string;
}

export type NpcChanges = Partial<Omit<Npc, 'id' | 'updated_at'>>;

const COLUMNS =
  'id, nome, grupos, arcana, confidente, retrato, retrato_thumb, descricao, oculto, updated_at';
const BUCKET = 'npc-images';
/**
 * Shorter side of a portrait's small copy. The list and the detail both show it (one download
 * per portrait), so it's sized for the detail box (about 150 px) at 2x density.
 */
const THUMB_SIDE = 320;

// Every NPC write bumps codex_state, which reloads the whole list. A reload that started
// before (or overlaps) a write would bring back the old row and undo the editor's optimistic
// change (e.g. a checkbox ticked right after another field was saved), so reloads are
// discarded and retried until no write is in flight.
let writeSeq = 0;
let writesInFlight = 0;
const afterWrites = new Set<() => void>();

async function trackWrite<T>(write: () => PromiseLike<T>): Promise<T> {
  writeSeq++;
  writesInFlight++;
  try {
    return await write();
  } finally {
    writesInFlight--;
    writeSeq++;
    if (writesInFlight === 0) {
      const waiting = [...afterWrites];
      afterWrites.clear();
      waiting.forEach((f) => f());
    }
  }
}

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
    const load = (): void => {
      const seq = writeSeq;
      void client
        .from('npcs')
        .select(COLUMNS)
        .order('nome')
        .then(({ data }) => {
          if (cancelled || !data) return;
          if (writesInFlight > 0) {
            afterWrites.add(load);
            return;
          }
          if (seq !== writeSeq) return load();
          setNpcs(data as Npc[]);
        });
    };
    // Each user of the list gets its own channel: a page may show it in two places at once.
    const channel = client
      .channel(`npcs:${crypto.randomUUID()}`)
      // Every NPC change bumps codex_state.rev (also when an NPC gets hidden, which players
      // would never hear about from the npcs table itself).
      .on('postgres_changes', { event: '*', schema: 'public', table: 'codex_state' }, () => {
        void load();
      });
    const stop = subscribeThenLoad(channel, () => void load());
    return () => {
      cancelled = true;
      afterWrites.delete(load);
      stop();
      void client.removeChannel(channel);
    };
  }, [userId, hasProfile]);

  return { npcs, setNpcs };
}

/** "Escola", "Metaverso"… for the group filter and suggestions. */
export function groupsOf(npcs: Npc[]): string[] {
  return [...new Set(npcs.flatMap((n) => n.grupos.map((g) => g.trim())).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, 'pt-BR'),
  );
}

/** Most groups an NPC can be in (the database refuses more). */
export const MAX_GROUPS = 12;
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * The list with `name` added at the end, or null when there is nothing to add: blank, already
 * there (accents and case ignored), or the list is full. Names are cut to 40 characters.
 */
export function addGroup(grupos: string[], name: string): string[] | null {
  const g = name.trim().replace(/\s+/g, ' ').slice(0, 40).trim();
  if (!g || grupos.length >= MAX_GROUPS) return null;
  if (grupos.some((x) => fold(x) === fold(g))) return null;
  return [...grupos, g];
}

export function filterNpcs(
  npcs: Npc[],
  f: { q: string; grupo: string; soConfidentes: boolean },
): Npc[] {
  const q = fold(f.q.trim());
  return npcs.filter(
    (n) =>
      (!q || fold(`${n.nome} ${n.grupos.join(' ')} ${n.descricao}`).includes(q)) &&
      (!f.grupo || n.grupos.includes(f.grupo)) &&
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
  const client = supabase;
  const { error } = await trackWrite(() => client.from('npcs').update(changes).eq('id', id));
  return message(error);
}

export async function deleteNpc(npc: Npc): Promise<void> {
  if (!supabase) return;
  const files = [npc.retrato, npc.retrato_thumb].filter((p): p is string => !!p);
  if (files.length) await supabase.storage.from(BUCKET).remove(files);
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

/** Uploads a portrait (shrunk to WebP) and its small copy; returns both storage paths. */
export async function uploadPortrait(
  npcId: string,
  file: File,
): Promise<{ retrato: string; retrato_thumb: string }> {
  if (!supabase) throw new Error('Sem conexão');
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem');
  const stamp = Date.now();
  const paths = {
    retrato: `${npcId}/retrato-${stamp}.webp`,
    retrato_thumb: thumbPathFor(`${npcId}/retrato-${stamp}.webp`),
  };
  const [full, small] = await Promise.all([shrink(file), thumbnail(file, THUMB_SIDE)]);
  for (const [path, blob] of [
    [paths.retrato, full],
    [paths.retrato_thumb, small],
  ] as const) {
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
      contentType: 'image/webp',
      upsert: false,
      cacheControl: IMMUTABLE_CACHE,
    });
    if (error) throw new Error(error.message);
  }
  return paths;
}

/** GM: gives an older portrait (uploaded before thumbnails) its list thumbnail, once. */
export async function addMissingPortraitThumb(npc: Npc): Promise<string | null> {
  if (!supabase || !npc.retrato || npc.retrato_thumb) return null;
  const thumb = await createThumbFor(BUCKET, npc.retrato, (b) => thumbnail(b, THUMB_SIDE));
  if (!thumb) return null;
  const { error } = await supabase
    .from('npcs')
    .update({ retrato_thumb: thumb })
    .eq('id', npc.id)
    .eq('retrato', npc.retrato);
  return error ? null : thumb;
}

export async function removePortrait(...paths: (string | null)[]): Promise<void> {
  const files = paths.filter((p): p is string => !!p);
  if (files.length) await supabase?.storage.from(BUCKET).remove(files);
}

/**
 * The portrait file to show: the small copy when there is one (older portraits only have the
 * full image). The list and the detail use the same file, so opening an NPC shows the image
 * the list already loaded instead of downloading it again.
 */
export function portraitPath(npc: Pick<Npc, 'retrato' | 'retrato_thumb'>): string | null {
  return npc.retrato_thumb ?? npc.retrato;
}

/** Signed URL for a portrait (the bucket is private), cached across screens. */
export function usePortraitUrl(path: string | null): string | null {
  return useSignedUrl(BUCKET, path);
}
