import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

const BUCKET = 'sheet-images';
const MAX_SIDE = 768;

/** Shrinks an image in the browser and converts it to WebP before upload (saves storage). */
export async function shrink(file: File, maxSide = MAX_SIDE): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Falha ao converter a imagem'))),
      'image/webp',
      0.85,
    ),
  );
}

/** Uploads an image for a character and returns its storage path. */
export async function uploadSheetImage(
  characterId: string,
  file: File,
  name: string,
): Promise<string> {
  if (!supabase) throw new Error('Servidor não configurado');
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem');
  const blob = await shrink(file);
  const path = `${characterId}/${name}-${Date.now()}.webp`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/webp', upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

export async function deleteSheetImage(path: string): Promise<void> {
  await supabase?.storage.from(BUCKET).remove([path]);
}

/** Temporary URL for a private image (the bucket isn't public). */
export function useSheetImageUrl(path: string | null): string | null {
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
