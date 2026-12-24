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

/** What is dragged in the music library. */
export type DragItem = { kind: 'track' | 'folder'; id: string };
/** The root's container id (folders are containers too, by their ids). */
export const ROOT = 'root';
/**
 * Where a dragged item lands: a container (the root, or a folder by id) and a position among
 * its items as they are now (the dragged item included, if it is there).
 */
export type DropAt = { container: string; index: number };

export type Placement =
  /** The root's new order; `trackId` left its folder for the root. */
  | { kind: 'root'; items: { id: string; folder: boolean }[]; trackId: string | null }
  /** A folder's new order of tracks; `trackId` is the one placed in it. */
  | { kind: 'folder'; folderId: string; ids: string[]; trackId: string };

const rootEntry = (i: RootItem) =>
  i.kind === 'folder' ? { id: i.folder.id, folder: true } : { id: i.asset.id, folder: false };

/**
 * The new arrangement once `item` is dropped at `at`, or null when nothing changes (or the
 * drop isn't allowed: folders only live in the root).
 */
export function placeItem(tree: RootItem[], item: DragItem, at: DropAt): Placement | null {
  if (item.kind === 'folder' && at.container !== ROOT) return null;
  // Where it is now.
  let from: DropAt | null = null;
  tree.forEach((i, k) => {
    if (i.kind === 'folder' && item.kind === 'folder' && i.folder.id === item.id)
      from = { container: ROOT, index: k };
    if (i.kind === 'track' && item.kind === 'track' && i.asset.id === item.id)
      from = { container: ROOT, index: k };
    if (i.kind === 'folder' && item.kind === 'track') {
      const t = i.tracks.findIndex((x) => x.id === item.id);
      if (t >= 0) from = { container: i.folder.id, index: t };
    }
  });
  if (!from) return null;
  const src: DropAt = from;
  let index = at.index;
  if (src.container === at.container) {
    if (src.index < index) index -= 1;
    if (index === src.index) return null;
  }
  if (at.container === ROOT) {
    const moving =
      src.container === ROOT
        ? tree[src.index]!
        : (() => {
            const f = tree.find((i) => i.kind === 'folder' && i.folder.id === src.container);
            const t = f && f.kind === 'folder' ? f.tracks[src.index]! : null;
            return { kind: 'track' as const, asset: t! };
          })();
    const rest = tree.filter((i) => rootKey(i) !== rootKey(moving));
    rest.splice(Math.max(0, Math.min(rest.length, index)), 0, moving);
    return {
      kind: 'root',
      items: rest.map(rootEntry),
      trackId: item.kind === 'track' && src.container !== ROOT ? item.id : null,
    };
  }
  const folder = tree.find((i) => i.kind === 'folder' && i.folder.id === at.container);
  if (!folder || folder.kind !== 'folder') return null;
  const ids = folder.tracks.map((t) => t.id).filter((id) => id !== item.id);
  ids.splice(Math.max(0, Math.min(ids.length, index)), 0, item.id);
  return { kind: 'folder', folderId: at.container, ids, trackId: item.id };
}
