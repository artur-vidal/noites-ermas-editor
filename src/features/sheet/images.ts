import { supabase } from '../../lib/supabase';
import { IMMUTABLE_CACHE, prefetchImages, useSignedUrl } from '../../lib/signedUrls';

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
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    contentType: 'image/webp',
    upsert: false,
    cacheControl: IMMUTABLE_CACHE,
  });
  if (error) throw new Error(error.message);
  return path;
}

export async function deleteSheetImage(path: string): Promise<void> {
  await supabase?.storage.from(BUCKET).remove([path]);
}

/** Signed URL for a private sheet image (the bucket isn't public), cached across screens. */
export function useSheetImageUrl(path: string | null): string | null {
  return useSignedUrl(BUCKET, path);
}

/** Warms the cache for images that are about to be shown (e.g. every persona's art). */
export function prefetchSheetImages(
  paths: (string | null | undefined)[],
  priority: 'auto' | 'low' = 'auto',
): void {
  prefetchImages(BUCKET, paths, priority);
}
