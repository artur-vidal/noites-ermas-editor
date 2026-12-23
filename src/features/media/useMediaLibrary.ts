import { useConfirm } from '../../ui';
import { supabase } from '../../lib/supabase';
import type { MediaAsset, MediaKind } from './controller';
import { useMedia, useMediaController } from './mediaContext';
import { readiness } from './timeline';

/** Everyone who joined has loaded the prepared music / cutscene (and its linked music). */
export function useAllReady(channel: 'music' | 'video'): boolean {
  const media = useMedia();
  const row = media.rows[channel];
  if (!row || row.status !== 'preparing') return false;
  const ok = readiness(media.clients, channel, row.token).allReady;
  const music = media.rows.music;
  if (channel === 'video' && music?.start_with === 'video' && music.status === 'preparing') {
    return ok && readiness(media.clients, 'music', music.token).allReady;
  }
  return ok;
}

/** One library (music, ambience, effects or cutscenes), in the GM's order. */
export function useLibrary(kind: MediaKind): MediaAsset[] {
  return useMedia().assets.filter((a) => a.kind === kind);
}

/** Moves one item of a library to index `to` and saves the new order. */
export function useMoveAsset(list: MediaAsset[]) {
  const controller = useMediaController()!;
  return (id: string, to: number) => {
    const ids = list.map((a) => a.id).filter((x) => x !== id);
    ids.splice(to, 0, id);
    void controller.reorderAssets(ids);
  };
}

/** Deletes a file from the library (after confirming). */
export function useRemoveAsset() {
  const confirm = useConfirm();
  const controller = useMediaController();
  return async (a: MediaAsset) => {
    if (!supabase) return;
    if (
      !(await confirm({
        title: `Apagar "${a.title}" da biblioteca?`,
        tone: 'danger',
        confirmLabel: 'Apagar',
      }))
    )
      return;
    await supabase.storage.from('media').remove([a.storage_path]);
    await supabase.from('media_assets').delete().eq('id', a.id);
    await controller?.refreshAssets();
  };
}
