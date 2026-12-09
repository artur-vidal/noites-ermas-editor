import { describe, expect, it } from 'vitest';
import { applyHidden } from './gameListsContext';
import type { ListItemRow } from './gameLists';

const custom: ListItemRow = {
  id: '1',
  kind: 'status',
  key: 'Medo',
  custom: true,
  hidden: false,
  data: {},
  updated_at: '',
};

describe('applyHidden (optimistic hide/show)', () => {
  it('hides and shows a custom item in place', () => {
    expect(applyHidden([custom], 'status', 'Medo', true, true)[0]!.hidden).toBe(true);
  });

  it('hides a book item with a marker row and shows it again by removing it', () => {
    const hidden = applyHidden([custom], 'classe', 'Guerreiro', false, true);
    expect(hidden).toHaveLength(2);
    expect(hidden[1]).toMatchObject({
      kind: 'classe',
      key: 'Guerreiro',
      custom: false,
      hidden: true,
    });
    expect(applyHidden(hidden, 'classe', 'Guerreiro', false, false)).toEqual([custom]);
  });
});
