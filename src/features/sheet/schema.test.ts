import { describe, expect, it } from 'vitest';
import { emptySheet, mergeDefaults, normalizeSheet } from './schema';
import { getAt, setAt } from './path';

describe('normalizeSheet', () => {
  it('returns a full sheet for an empty document', () => {
    expect(normalizeSheet({})).toEqual(emptySheet());
  });

  it('keeps stored values and fills missing ones', () => {
    const sheet = normalizeSheet({
      ficha: { combate: { VIT: { base: 3 } } },
      personas: [{ nome: 'Pyro Jack', magias: [{ nome: 'Agi' }] }],
    });
    expect(sheet.ficha.combate.VIT).toEqual({ base: 3 });
    expect(sheet.personas[0]?.nome).toBe('Pyro Jack');
    expect(sheet.personas[0]?.magias[0]?.nome).toBe('Agi');
    expect(sheet.personas[0]?.magias[0]?.usosMax).toBeNull();
    expect(sheet.personas[0]?.resistencias.fogo).toBe('');
  });

  it('ignores values of the wrong kind', () => {
    const sheet = normalizeSheet({ ficha: { identidade: 'oops', aspectos: 'x' } });
    expect(sheet.ficha.identidade.personagem).toBe('');
    expect(sheet.ficha.aspectos).toEqual(['', '', '', '']);
  });

  it('always has 22 confidants and 3 Portas da Morte markers', () => {
    const sheet = normalizeSheet({
      informacoes: { vinculos: { confidentes: [{ nome: 'Igor', rank: 3 }] } },
      ficha: { vitais: { marcadores: [true] } },
    });
    expect(sheet.informacoes.vinculos.confidentes).toHaveLength(22);
    expect(sheet.informacoes.vinculos.confidentes[0]).toEqual({ nome: 'Igor', rank: 3 });
    expect(sheet.ficha.vitais.marcadores).toEqual([true, false, false]);
  });

  it('mergeDefaults keeps extra keys the app does not know yet', () => {
    expect(mergeDefaults({ a: 1 }, { a: 2, futuro: true })).toEqual({ a: 2, futuro: true });
  });
});

describe('path helpers', () => {
  it('setAt creates parents and does not mutate', () => {
    const doc = { a: { b: 1 } };
    const next = setAt(doc, ['a', 'c', 'd'], 2);
    expect(next).toEqual({ a: { b: 1, c: { d: 2 } } });
    expect(doc).toEqual({ a: { b: 1 } });
  });

  it('setAt and getAt work through arrays', () => {
    const doc = { list: [{ n: 1 }, { n: 2 }] };
    const next = setAt(doc, ['list', '1', 'n'], 5);
    expect(getAt(next, ['list', '1', 'n'])).toBe(5);
    expect(Array.isArray(next.list)).toBe(true);
  });
});

describe('buffs', () => {
  it('normalizes stored buffs and keeps their ids', () => {
    const sheet = normalizeSheet({
      ficha: {
        buffs: [
          { id: 'b1', alvo: 'FOR', valor: 2 },
          { id: 'b2', alvo: 'AGI', ativo: 0 },
        ],
      },
    });
    expect(sheet.ficha.buffs).toEqual([
      { id: 'b1', nome: '', alvo: 'FOR', valor: 2, ativo: true, duracao: null },
      { id: 'b2', nome: '', alvo: 'AGI', valor: null, ativo: false, duracao: null },
    ]);
  });
});
