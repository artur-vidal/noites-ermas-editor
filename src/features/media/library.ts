import type { MediaAsset, MediaFolder } from './controller';

/** Lowercase, without accents: "Música" and "musica" match. */
export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Every word of the query appears in the title (in any order). Empty query: everything. */
export function matchesSearch(title: string, query: string): boolean {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const t = normalizeSearch(title);
  return words.every((w) => t.includes(w));
}

export type RootItem =
  | { kind: 'folder'; folder: MediaFolder; tracks: MediaAsset[] }
  | { kind: 'track'; asset: MediaAsset };

/** A root item's identity in the root order (folders and loose tracks share it). */
export const rootKey = (item: RootItem) =>
  item.kind === 'folder' ? `f:${item.folder.id}` : `t:${item.asset.id}`;

/**
 * The music library as the GM arranged it: the root holds folders and loose tracks in one
 * order; each folder holds its tracks in their own order. A track whose folder is unknown
 * (just deleted, not loaded yet) shows in the root.
 */
export function musicTree(tracks: MediaAsset[], folders: MediaFolder[]): RootItem[] {
  const byFolder = new Map<string, MediaAsset[]>(folders.map((f) => [f.id, []]));
  const loose: MediaAsset[] = [];
  const byOrder = (a: { sort_order: number }, b: { sort_order: number }) =>
    a.sort_order - b.sort_order;
  for (const t of [...tracks].sort(byOrder)) {
    const inFolder = t.folder_id ? byFolder.get(t.folder_id) : undefined;
    if (inFolder) inFolder.push(t);
    else loose.push(t);
  }
  const items: { item: RootItem; order: number; tie: number; name: string }[] = [
    ...folders.map((folder) => ({
      item: { kind: 'folder' as const, folder, tracks: byFolder.get(folder.id)! },
      order: folder.sort_order,
      tie: 0,
      name: folder.name,
    })),
    ...loose.map((asset) => ({
      item: { kind: 'track' as const, asset },
      order: asset.sort_order,
      tie: 1,
      name: asset.title,
    })),
  ];
  // Same position: folders first, then by name (a stable order until the GM moves things).
  items.sort((a, b) => a.order - b.order || a.tie - b.tie || a.name.localeCompare(b.name, 'pt-BR'));
  return items.map((x) => x.item);
}

/**
 * The tree filtered by a search: tracks whose title matches, inside their folders; a folder
 * whose name matches shows all its tracks. Folders left empty by the search are dropped.
 */
export function searchTree(tree: RootItem[], query: string): RootItem[] {
  if (!normalizeSearch(query)) return tree;
  return tree.flatMap((item): RootItem[] => {
    if (item.kind === 'track') return matchesSearch(item.asset.title, query) ? [item] : [];
    if (matchesSearch(item.folder.name, query)) return [item];
    const tracks = item.tracks.filter((t) => matchesSearch(t.title, query));
    return tracks.length > 0 ? [{ ...item, tracks }] : [];
  });
}

/** The root order with one item moved from index `from` to index `to`. */
export function moveInList<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, item!);
  return next;
}

/**
 * The root order once a folder is deleted: its tracks take its place, in their order.
 * Returned as the items to save ({ id, folder }).
 */
export function rootAfterDeleting(tree: RootItem[], folderId: string) {
  return tree.flatMap((item) => {
    if (item.kind === 'track') return [{ id: item.asset.id, folder: false }];
    if (item.folder.id !== folderId) return [{ id: item.folder.id, folder: true }];
    return item.tracks.map((t) => ({ id: t.id, folder: false }));
  });
}
