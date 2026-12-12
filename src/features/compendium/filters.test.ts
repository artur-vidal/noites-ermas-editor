import { describe, expect, it } from 'vitest';
import type { CompendiumEntry } from './compendium';
import { applyFilters, emptyFilters, leadingNumber, optionsFor, typeOptions } from './filters';

const persona = (nome: string, nivel: number | undefined, tipo: string, arcana: string) =>
  ({
    id: nome,
    kind: 'persona',
    nome,
    fonte: 'Livro',
    pagina: null,
    dados: { nivel, tipo, arcana },
  }) as CompendiumEntry;

const ps = [
  persona('Pixie', 2, 'Raio / Cura', 'VI – Os Amantes'),
  persona('Jack Frost', 8, 'Gelo / Debuff', 'I – O Mago'),
  persona('Pyro Jack', 5, 'Fogo / Debuff', 'I – O Mago'),
  persona('Sem nível', undefined, 'Fogo', 'IX – O Eremita'),
];

describe('compendium filters', () => {
  it('sorts Personas by level, unknown levels last', () => {
    const f = emptyFilters('persona');
    expect(applyFilters(ps, f).map((e) => e.nome)).toEqual([
      'Pixie',
      'Pyro Jack',
      'Jack Frost',
      'Sem nível',
    ]);
    expect(applyFilters(ps, { ...f, sort: 'nivel-desc' }).map((e) => e.nome)[0]).toBe('Jack Frost');
  });
  it('needs every chosen type, and filters by arcana', () => {
    const f = emptyFilters('persona');
    expect(applyFilters(ps, { ...f, tipos: ['Debuff'] })).toHaveLength(2);
    expect(applyFilters(ps, { ...f, tipos: ['Fogo', 'Debuff'] }).map((e) => e.nome)).toEqual([
      'Pyro Jack',
    ]);
    expect(applyFilters(ps, { ...f, fields: { arcana: 'I – O Mago' } })).toHaveLength(2);
  });
  it('lists options in book order', () => {
    expect(optionsFor(ps, 'arcana')).toEqual(['I – O Mago', 'VI – Os Amantes', 'IX – O Eremita']);
    expect(typeOptions(ps)).toContain('Gelo');
    expect(optionsFor(ps, 'tipo')).toContain('Cura');
  });
  it('reads costs', () => {
    expect(leadingNumber('6 PR')).toBe(6);
    expect(leadingNumber('Especial')).toBeNull();
    expect(leadingNumber('VIT + 2')).toBeNull();
  });
});
