import { describe, expect, it } from 'vitest';
import type { MediaAsset, MediaFolder } from './controller';
import {
  matchesSearch,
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
