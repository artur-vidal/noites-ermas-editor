import { describe, expect, it } from 'vitest';
import type { MediaAsset, MediaFolder } from './controller';
import {
  matchesSearch,
  placeItem,
  moveInList,
  musicTree,
  rootAfterDeleting,
  rootKey,
  searchTree,
} from './library';

const track = (id: string, sort_order: number, folder_id: string | null = null, title = id) =>
  ({ id, title, sort_order, folder_id, kind: 'music' }) as MediaAsset;
const folder = (id: string, sort_order: number, name = id): MediaFolder => ({
  id,
  name,
  sort_order,
});

describe('search', () => {
  it('ignores case and accents; every word must appear', () => {
    expect(matchesSearch('Música da Taverna', 'musica')).toBe(true);
    expect(matchesSearch('Música da Taverna', 'TAVERNA mús')).toBe(true);
    expect(matchesSearch('Música da Taverna', 'batalha')).toBe(false);
    expect(matchesSearch('qualquer', '   ')).toBe(true);
  });
});

describe('the music library tree', () => {
  const folders = [folder('f1', 1, 'Batalhas'), folder('f2', 3, 'Cidades')];
  const tracks = [
    track('a', 0),
    track('b', 2),
    track('x', 1, 'f1', 'Chefe final'),
    track('y', 0, 'f1', 'Emboscada'),
    track('z', 0, 'gone'), // its folder doesn't exist (anymore): the root
  ];

  it('the root holds folders and loose tracks in one order; folders hold theirs', () => {
    const tree = musicTree(tracks, folders);
    expect(tree.map(rootKey)).toEqual(['t:a', 't:z', 'f:f1', 't:b', 'f:f2']);
    const f1 = tree[2]!;
    expect(f1.kind === 'folder' && f1.tracks.map((t) => t.id)).toEqual(['y', 'x']);
  });

  it('a search keeps matching tracks in their folders, and whole folders whose name matches', () => {
    const tree = musicTree(tracks, folders);
    const byTrack = searchTree(tree, 'chefe');
    expect(byTrack.map(rootKey)).toEqual(['f:f1']);
    expect(byTrack[0]!.kind === 'folder' && byTrack[0]!.tracks.map((t) => t.id)).toEqual(['x']);
    const byFolder = searchTree(tree, 'batalhas');
    expect(byFolder[0]!.kind === 'folder' && byFolder[0]!.tracks).toHaveLength(2);
    expect(searchTree(tree, 'cidades').map(rootKey)).toEqual(['f:f2']);
    expect(searchTree(tree, 'nada assim')).toEqual([]);
  });

  it('moving an item in the root; deleting a folder puts its tracks in its place', () => {
    const tree = musicTree(tracks, folders);
    expect(moveInList(tree, 2, 0).map(rootKey)).toEqual(['f:f1', 't:a', 't:z', 't:b', 'f:f2']);
    expect(rootAfterDeleting(tree, 'f1')).toEqual([
      { id: 'a', folder: false },
      { id: 'z', folder: false },
      { id: 'y', folder: false },
      { id: 'x', folder: false },
      { id: 'b', folder: false },
      { id: 'f2', folder: true },
    ]);
  });
});

describe('dragging in the music library', () => {
  const folders = [folder('f1', 1), folder('f2', 3)];
  const tracks = [track('a', 0), track('b', 2), track('x', 0, 'f1'), track('y', 1, 'f1')];
  const tree = musicTree(tracks, folders); // a, f1[x, y], b, f2[]

  it('reorders the root (positions count the dragged item, as they are now)', () => {
    expect(placeItem(tree, { kind: 'track', id: 'a' }, { container: 'root', index: 3 })).toEqual({
      kind: 'root',
      items: [
        { id: 'f1', folder: true },
        { id: 'b', folder: false },
        { id: 'a', folder: false },
        { id: 'f2', folder: true },
      ],
      trackId: null,
    });
    // Folders move in the root too; dropping right where it is changes nothing.
    expect(
      placeItem(tree, { kind: 'folder', id: 'f2' }, { container: 'root', index: 0 })!.kind,
    ).toBe('root');
    expect(placeItem(tree, { kind: 'track', id: 'a' }, { container: 'root', index: 1 })).toBeNull();
  });

  it('reorders inside a folder, moves into one, and out to the root', () => {
    expect(placeItem(tree, { kind: 'track', id: 'y' }, { container: 'f1', index: 0 })).toEqual({
      kind: 'folder',
      folderId: 'f1',
      ids: ['y', 'x'],
      trackId: 'y',
    });
    expect(placeItem(tree, { kind: 'track', id: 'b' }, { container: 'f1', index: 1 })).toEqual({
      kind: 'folder',
      folderId: 'f1',
      ids: ['x', 'b', 'y'],
      trackId: 'b',
    });
    const out = placeItem(tree, { kind: 'track', id: 'x' }, { container: 'root', index: 0 });
    expect(out).toMatchObject({ kind: 'root', trackId: 'x' });
    expect(out!.kind === 'root' && out!.items.map((i) => i.id)).toEqual([
      'x',
      'a',
      'f1',
      'b',
      'f2',
    ]);
  });

  it('folders stay in the root', () => {
    expect(placeItem(tree, { kind: 'folder', id: 'f2' }, { container: 'f1', index: 0 })).toBeNull();
  });
});
