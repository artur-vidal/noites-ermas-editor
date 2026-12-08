import { describe, expect, it } from 'vitest';
import { mergeNewest, type Confidant } from './confidants';

const c = (arcana: number, nome: string, at: string): Confidant => ({
  arcana,
  nome,
  rank: null,
  updated_at: at,
});

describe('mergeNewest', () => {
  it('takes the incoming rows when there is nothing yet', () => {
    expect(mergeNewest(null, [c(0, 'Igor', '2026-01-01T00:00:00Z')])).toHaveLength(1);
  });

  it('never replaces a row with an older version (a late reload)', () => {
    const live = [c(0, 'Igor', '2026-01-01T00:00:05Z')];
    const lateLoad = [c(0, '', '2026-01-01T00:00:01Z')];
    expect(mergeNewest(live, lateLoad)[0]?.nome).toBe('Igor');
  });

  it('accepts newer versions and keeps the order by Arcana', () => {
    const prev = [c(0, 'a', '2026-01-01T00:00:00Z'), c(1, 'b', '2026-01-01T00:00:00Z')];
    const merged = mergeNewest(prev, [c(1, 'B', '2026-01-01T00:00:09Z')]);
    expect(merged.map((x) => x.nome)).toEqual(['a', 'B']);
  });
});
