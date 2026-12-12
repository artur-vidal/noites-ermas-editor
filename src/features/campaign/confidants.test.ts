import { describe, expect, it } from 'vitest';
import {
  byArcana,
  freeArcana,
  mergeLoad,
  mergeNewest,
  rankOf,
  type Bond,
  type Confidant,
} from './confidants';

const c = (id: string, arcana: number, nome: string, at: string): Confidant => ({
  id,
  arcana,
  nome,
  updated_at: at,
});

const bond = (character_id: string, arcana: number, rank: number): Bond => ({
  id: `${character_id}:${arcana}`,
  character_id,
  arcana,
  rank,
  updated_at: '2026-01-01',
});

describe('mergeNewest', () => {
  it('takes the incoming rows when there is nothing yet', () => {
    expect(mergeNewest(null, [c('1', 0, 'Igor', '2026-01-01T00:00:00Z')], byArcana)).toHaveLength(
      1,
    );
  });

  it('never replaces a row with an older version (a late reload)', () => {
    const live = [c('1', 0, 'Igor', '2026-01-01T00:00:05Z')];
    const lateLoad = [c('1', 0, '', '2026-01-01T00:00:01Z')];
    expect(mergeNewest(live, lateLoad, byArcana)[0]?.nome).toBe('Igor');
  });

  it('accepts newer versions and keeps the Arcana order', () => {
    const prev = [c('2', 3, 'b', '2026-01-01T00:00:00Z'), c('1', 5, 'a', '2026-01-01T00:00:00Z')];
    const merged = mergeNewest(
      prev,
      [c('3', 1, 'x', '2026-01-01T00:00:00Z'), c('2', 3, 'B', '2026-01-01T00:00:09Z')],
      byArcana,
    );
    expect(merged.map((x) => x.nome)).toEqual(['x', 'B', 'a']);
  });
});

describe('mergeLoad', () => {
  it('drops rows the load no longer has (removed elsewhere)', () => {
    const prev = [c('1', 0, 'Igor', '2026-01-01T00:00:00Z'), c('2', 1, 'Hana', '2026-01-01')];
    expect(mergeLoad(prev, [c('2', 1, 'Hana', '2026-01-01')], byArcana).map((r) => r.id)).toEqual([
      '2',
    ]);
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

describe('rankOf', () => {
  it("is the character's own bond, 0 without one", () => {
    const bonds = [bond('ana', 0, 30), bond('bia', 0, 70)];
    expect(rankOf(bonds, 'ana', 0)).toBe(30);
    expect(rankOf(bonds, 'bia', 0)).toBe(70);
    expect(rankOf(bonds, 'ana', 6)).toBe(0);
  });
});
