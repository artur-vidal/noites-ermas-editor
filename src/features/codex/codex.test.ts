import { describe, expect, it } from 'vitest';
import { addGroup, filterNpcs, groupsOf, MAX_GROUPS, portraitPath, type Npc } from './codex';

const npc = (nome: string, grupos: string[] = [], extra: Partial<Npc> = {}): Npc => ({
  id: nome,
  nome,
  grupos,
  arcana: null,
  confidente: false,
  retrato: null,
  retrato_thumb: null,
  descricao: '',
  oculto: false,
  updated_at: '',
  ...extra,
});

const list = [
  npc('Hana', ['Escola', 'Clube de Teatro'], {
    confidente: true,
    arcana: 6,
    descricao: 'Presidente do clube',
  }),
  npc('Takeshi', ['Escola']),
  npc('Igor', ['Velvet Room']),
];

describe('codex', () => {
  it('shows the small copy everywhere, the full image only when there is no small copy', () => {
    expect(
      portraitPath(npc('A', [], { retrato: 'a/r.webp', retrato_thumb: 'a/r-thumb.webp' })),
    ).toBe('a/r-thumb.webp');
    expect(portraitPath(npc('B', [], { retrato: 'b/r.webp' }))).toBe('b/r.webp');
    expect(portraitPath(npc('C'))).toBeNull();
  });
  it('groups, sorted, without blanks or repeats', () => {
    expect(groupsOf([...list, npc('X')])).toEqual(['Clube de Teatro', 'Escola', 'Velvet Room']);
  });

  it('filters by text (accents ignored), group and Confidants', () => {
    expect(
      filterNpcs(list, { q: 'clube', grupo: '', soConfidentes: false }).map((n) => n.nome),
    ).toEqual(['Hana']);
    expect(filterNpcs(list, { q: '', grupo: 'Escola', soConfidentes: false })).toHaveLength(2);
    expect(filterNpcs(list, { q: '', grupo: '', soConfidentes: true }).map((n) => n.nome)).toEqual([
      'Hana',
    ]);
    expect(filterNpcs(list, { q: 'VELVÉT', grupo: '', soConfidentes: false })).toHaveLength(1);
    // Any of an NPC's groups matches, in the filter and in the search.
    expect(
      filterNpcs(list, { q: '', grupo: 'Clube de Teatro', soConfidentes: false }).map(
        (n) => n.nome,
      ),
    ).toEqual(['Hana']);
    expect(filterNpcs(list, { q: 'teatro', grupo: '', soConfidentes: false })).toHaveLength(1);
  });

  it('adds a group once (accents and case ignored), trimmed and capped', () => {
    expect(addGroup(['Escola'], '  Clube   de Teatro ')).toEqual(['Escola', 'Clube de Teatro']);
    expect(addGroup(['Família'], 'familia')).toBeNull();
    expect(addGroup(['Escola'], '   ')).toBeNull();
    expect(addGroup([], 'x'.repeat(60))).toEqual(['x'.repeat(40)]);
    const full = Array.from({ length: MAX_GROUPS }, (_, i) => `G${i}`);
    expect(addGroup(full, 'Mais um')).toBeNull();
  });
});
