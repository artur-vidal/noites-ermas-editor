import { supabase } from '../../lib/supabase';
import { signedUrl } from '../../lib/signedUrls';
import { shrink } from '../sheet/images';

/** "item": tilted image beside the text; "ser" (a being): image on top, text below. */
export type HandoutMode = 'item' | 'ser';

export interface Handout {
  id: string;
  titulo: string;
  descricao: string;
  modo: HandoutMode;
  imagem: string | null;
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
  'id, titulo, descricao, modo, imagem, sent_at, destinatarios, created_at';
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
    const path = `${row.id}/imagem-${Date.now()}.webp`;
    const up = await supabase.storage
      .from(BUCKET)
      .upload(path, await shrink(image, MAX_SIDE), { contentType: 'image/webp' });
    if (up.error) throw new Error(up.error.message);
    row = { ...row, imagem: path };
  }
  // Image and "sent" in one update, so players never get a handout without its image.
  const changes = {
    imagem: row.imagem,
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

/** Switches between the item and ser layouts. */
export async function setHandoutMode(id: string, modo: HandoutMode): Promise<Handout> {
  if (!supabase) throw new Error('Sem conexão');
  const { data, error } = await supabase
    .from('handouts')
    .update({ modo })
    .eq('id', id)
    .select(HANDOUT_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Erro ao salvar');
  return data as Handout;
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
  if (h.imagem) await supabase.storage.from(BUCKET).remove([h.imagem]);
  await supabase.from('handouts').delete().eq('id', h.id);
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
