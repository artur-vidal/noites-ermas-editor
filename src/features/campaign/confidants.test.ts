import { describe, expect, it } from 'vitest';
import { freeArcana, mergeLoad, mergeNewest, type Confidant } from './confidants';

const c = (id: string, arcana: number, nome: string, at: string, rank = 0): Confidant => ({
  id,
  arcana,
  nome,
  rank,
  updated_at: at,
});

describe('mergeNewest', () => {
  it('takes the incoming rows when there is nothing yet', () => {
    expect(mergeNewest(null, [c('1', 0, 'Igor', '2026-01-01T00:00:00Z')])).toHaveLength(1);
  });

  it('never replaces a row with an older version (a late reload)', () => {
    const live = [c('1', 0, 'Igor', '2026-01-01T00:00:05Z', 40)];
    const lateLoad = [c('1', 0, '', '2026-01-01T00:00:01Z', 0)];
    expect(mergeNewest(live, lateLoad)[0]).toMatchObject({ nome: 'Igor', rank: 40 });
  });

  it('accepts newer versions and keeps the Arcana order', () => {
    const prev = [c('2', 3, 'b', '2026-01-01T00:00:00Z'), c('1', 5, 'a', '2026-01-01T00:00:00Z')];
    const merged = mergeNewest(prev, [
      c('3', 1, 'x', '2026-01-01T00:00:00Z'),
      c('2', 3, 'B', '2026-01-01T00:00:09Z'),
    ]);
    expect(merged.map((x) => x.nome)).toEqual(['x', 'B', 'a']);
  });
});

describe('mergeLoad', () => {
  it('drops rows the load no longer has (removed elsewhere)', () => {
    const prev = [c('1', 0, 'Igor', '2026-01-01T00:00:00Z'), c('2', 1, 'Hana', '2026-01-01')];
    expect(mergeLoad(prev, [c('2', 1, 'Hana', '2026-01-01')]).map((r) => r.id)).toEqual(['2']);
  });
});

describe('freeArcana', () => {
  it('is the first Arcana without a confidant', () => {
    expect(freeArcana([c('1', 0, '', 'x'), c('2', 1, '', 'x')])).toBe(2);
  });

  it('is null when all 22 are taken', () => {
    expect(freeArcana(Array.from({ length: 22 }, (_, i) => c(String(i), i, '', 'x')))).toBeNull();
  });
});
