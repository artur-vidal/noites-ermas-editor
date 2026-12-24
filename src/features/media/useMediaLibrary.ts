import { useConfirm } from '../../ui';
import { supabase } from '../../lib/supabase';
import type { MediaAsset, MediaKind } from './controller';
import { useMedia, useMediaController } from './mediaContext';
import { readiness } from './timeline';
import { useDragSort } from './useDragSort';
import { useFlip } from '../../ui/motion';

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

/**
 * A flat library (ambience, cutscenes) reordered by its rows' grips: drag, or ↑/↓ on a focused
 * grip. `ordered` is the library in the order shown (live while dragging); each row needs
 * `rowRef(id)` and its grip `handleProps(id)`.
 */
export function useLibrarySort(list: MediaAsset[]) {
  const controller = useMediaController()!;
  const { order, draggingId, itemRef, handleProps } = useDragSort({
    ids: list.map((a) => a.id),
    onReorder: (ids) => void controller.reorderAssets(ids),
    layout: 'list',
  });
  const flipRef = useFlip(order.join('|'), { skip: draggingId });
  const byId = new Map(list.map((a) => [a.id, a]));
  const ordered = order.map((id) => byId.get(id)).filter((a): a is MediaAsset => !!a);
  const rowRef = (id: string) => (el: HTMLElement | null) => {
    itemRef(id)(el);
    flipRef(id)(el);
  };
  return { ordered, draggingId, rowRef, handleProps };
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
