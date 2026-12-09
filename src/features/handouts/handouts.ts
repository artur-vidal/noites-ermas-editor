import { supabase } from '../../lib/supabase';
import { shrink } from '../sheet/images';

export interface Handout {
  id: string;
  titulo: string;
  descricao: string;
  imagem: string | null;
  sent_at: string | null;
  created_at: string;
}

export const HANDOUT_COLUMNS = 'id, titulo, descricao, imagem, sent_at, created_at';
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

export async function createHandout(
  h: { titulo: string; descricao: string },
  image: File | null,
  send: boolean,
): Promise<Handout> {
  if (!supabase) throw new Error('Sem conexão');
  const { data, error } = await supabase
    .from('handouts')
    .insert({ titulo: h.titulo, descricao: h.descricao })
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
  const changes = { imagem: row.imagem, ...(send ? { sent_at: new Date().toISOString() } : {}) };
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
export async function sendHandout(id: string): Promise<Handout> {
  if (!supabase) throw new Error('Sem conexão');
  const { data, error } = await supabase
    .from('handouts')
    .update({ sent_at: new Date().toISOString() })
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

export async function signedImageUrl(path: string): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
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
