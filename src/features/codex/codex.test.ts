import { describe, expect, it } from 'vitest';
import { filterNpcs, groupsOf, portraitPath, type Npc } from './codex';

const npc = (nome: string, grupo = '', extra: Partial<Npc> = {}): Npc => ({
  id: nome,
  nome,
  grupo,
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
  npc('Hana', 'Escola', { confidente: true, arcana: 6, descricao: 'Presidente do clube' }),
  npc('Takeshi', 'Escola'),
  npc('Igor', 'Velvet Room'),
];

describe('codex', () => {
  it('shows the small copy everywhere, the full image only when there is no small copy', () => {
    expect(
      portraitPath(npc('A', '', { retrato: 'a/r.webp', retrato_thumb: 'a/r-thumb.webp' })),
    ).toBe('a/r-thumb.webp');
    expect(portraitPath(npc('B', '', { retrato: 'b/r.webp' }))).toBe('b/r.webp');
    expect(portraitPath(npc('C'))).toBeNull();
  });
  it('groups, sorted, without blanks or repeats', () => {
    expect(groupsOf([...list, npc('X')])).toEqual(['Escola', 'Velvet Room']);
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
  });
});
