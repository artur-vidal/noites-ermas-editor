import { supabase } from '../../lib/supabase';
import { createThumbFor, IMMUTABLE_CACHE, signedUrl, thumbPathFor } from '../../lib/signedUrls';
import { shrink, thumbnail } from '../sheet/images';

/**
 * "item": tilted image beside the text; "ser" (a being): image on top, text below;
 * "estatico": only the image, centred (the title is just the GM's label for it).
 */
export type HandoutMode = 'item' | 'ser' | 'estatico';

/** Static handouts show only the image: no text, and an image is required. */
export const isStatic = (m: HandoutMode) => m === 'estatico';

export const MODE_LABEL: Record<HandoutMode, string> = {
  item: 'Item',
  ser: 'Ser',
  estatico: 'Estático',
};

export interface Handout {
  id: string;
  titulo: string;
  descricao: string;
  modo: HandoutMode;
  imagem: string | null;
  /** Small copy for the GM's list (null for images uploaded before thumbnails existed). */
  imagem_thumb: string | null;
  sent_at: string | null;
  /** Player ids it was sent to; null = everyone. */
  destinatarios: string[] | null;
  created_at: string;
}

export interface Player {
  id: string;
  nome: string;
}

export const HANDOUT_COLUMNS =
  'id, titulo, descricao, modo, imagem, imagem_thumb, sent_at, destinatarios, created_at';
const BUCKET = 'handout-images';
/** Handouts are read on screen, so they keep more detail than portraits. */
const MAX_SIDE = 1600;

/** Seconds before players can click the handout away. */
export const CLOSE_AFTER_MS = 3000;

export async function listHandouts(): Promise<Handout[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('handouts')
    .select(HANDOUT_COLUMNS)
    .order('created_at', { ascending: false });
  return (data ?? []) as Handout[];
}

/** The players (not the GM), for choosing who gets a handout. */
export async function listPlayers(): Promise<Player[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('profiles')
    .select('id, username, display_name')
    .eq('role', 'player')
    .order('username');
  return ((data ?? []) as { id: string; username: string; display_name: string }[]).map((p) => ({
    id: p.id,
    nome: p.display_name || p.username,
  }));
}

/** "todos" or "Ana, Bia". */
export function recipientsLabel(ids: string[] | null, players: Player[]): string {
  if (ids === null) return 'todos';
  const names = ids.map((id) => players.find((p) => p.id === id)?.nome ?? '?');
  return names.join(', ') || 'ninguém';
}

export async function createHandout(
  h: { titulo: string; descricao: string; modo: HandoutMode },
  image: File | null,
  send: boolean,
  destinatarios: string[] | null = null,
): Promise<Handout> {
  if (!supabase) throw new Error('Sem conexão');
  const { data, error } = await supabase
    .from('handouts')
    .insert({ titulo: h.titulo, descricao: h.descricao, modo: h.modo })
    .select(HANDOUT_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Erro ao salvar');
  let row = data as Handout;
  if (image) {
    if (!image.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem');
    const stamp = Date.now();
    const path = `${row.id}/imagem-${stamp}.webp`;
    const thumbPath = thumbPathFor(path);
    const [full, small] = await Promise.all([shrink(image, MAX_SIDE), thumbnail(image)]);
    for (const [p, blob] of [
      [path, full],
      [thumbPath, small],
    ] as const) {
      const up = await supabase.storage.from(BUCKET).upload(p, blob, {
        contentType: 'image/webp',
        cacheControl: IMMUTABLE_CACHE,
      });
      if (up.error) throw new Error(up.error.message);
    }
    row = { ...row, imagem: path, imagem_thumb: thumbPath };
  }
  // Image and "sent" in one update, so players never get a handout without its image.
  const changes = {
    imagem: row.imagem,
    imagem_thumb: row.imagem_thumb,
    ...(send ? { sent_at: new Date().toISOString(), destinatarios } : {}),
  };
  const { data: updated, error: err } = await supabase
    .from('handouts')
    .update(changes)
    .eq('id', row.id)
    .select(HANDOUT_COLUMNS)
    .single();
  if (err || !updated) throw new Error(err?.message ?? 'Erro ao salvar');
  return updated as Handout;
}

/** Shows it (again) on every player's screen. */
export async function sendHandout(
  id: string,
  destinatarios: string[] | null = null,
): Promise<Handout> {
  if (!supabase) throw new Error('Sem conexão');
  const { data, error } = await supabase
    .from('handouts')
    .update({ sent_at: new Date().toISOString(), destinatarios })
    .eq('id', id)
    .select(HANDOUT_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Erro ao enviar');
  return data as Handout;
}

export async function deleteHandout(h: Handout): Promise<void> {
  if (!supabase) return;
  const files = [h.imagem, h.imagem_thumb].filter((p): p is string => !!p);
  if (files.length) await supabase.storage.from(BUCKET).remove(files);
  await supabase.from('handouts').delete().eq('id', h.id);
}

/**
 * GM: gives an older handout (uploaded before thumbnails) its list thumbnail, once. Returns
 * the updated row, or null when there was nothing to do or it failed (the list keeps the
 * full image then).
 */
export async function addMissingThumb(h: Handout): Promise<Handout | null> {
  if (!supabase || !h.imagem || h.imagem_thumb) return null;
  const thumb = await createThumbFor(BUCKET, h.imagem, (b) => thumbnail(b));
  if (!thumb) return null;
  const { data } = await supabase
    .from('handouts')
    .update({ imagem_thumb: thumb })
    .eq('id', h.id)
    .eq('imagem', h.imagem)
    .select(HANDOUT_COLUMNS)
    .maybeSingle();
  return (data as Handout | null) ?? null;
}

export function signedImageUrl(path: string): Promise<string | null> {
  return signedUrl(BUCKET, path);
}

/** Waits until the image is downloaded (so it slides in complete), at most `ms`. */
export function preload(url: string, ms = 4000): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    const done = () => resolve();
    img.onload = done;
    img.onerror = done;
    setTimeout(done, ms);
    img.src = url;
  });
}

/** A handout delivery: the same handout sent twice is shown twice. */
export function deliveryKey(h: Pick<Handout, 'id' | 'sent_at'>): string {
  return `${h.id}@${h.sent_at}`;
}
