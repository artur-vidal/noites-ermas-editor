import { describe, expect, it } from 'vitest';
import { BOOK_LISTS, mergeLists, parseEffects, slugKey, type ListItemRow } from './gameLists';

const row = (r: Partial<ListItemRow>): ListItemRow => ({
  id: r.key ?? 'x',
  kind: 'status',
  key: 'x',
  custom: true,
  hidden: false,
  data: {},
  updated_at: '2026-01-01T00:00:00Z',
  ...r,
});

describe('mergeLists', () => {
  it('starts with the book lists', () => {
    expect(BOOK_LISTS.classes.some((c) => c.name === 'Carta-Coringa' && c.source === 'livro')).toBe(
      true,
    );
    expect(BOOK_LISTS.types.find((t) => t.name === 'Fogo')?.icon).toBe('fire');
    expect(BOOK_LISTS.statuses.find((s) => s.key === 'medo')?.efeitos).toEqual({ esquivaDado: -1 });
  });

  it('adds custom items and hides book items', () => {
    const lists = mergeLists([
      row({ kind: 'classe', key: 'mesa-cavaleiro', data: { nome: 'Cavaleiro', maxPersonas: 2 } }),
      row({ kind: 'classe', key: 'Tocha', custom: false, hidden: true }),
      row({ kind: 'tipo', key: 'mesa-som', data: { nome: 'Som', icon: 'wind' } }),
      row({
        kind: 'status',
        key: 'mesa-sangrando',
        data: {
          nome: 'Sangrando',
          categoria: 'Misto',
          recuperacao: 50,
          efeitos: { danoPorTurnoPct: 10 },
        },
      }),
    ]);
    expect(lists.classes.find((c) => c.name === 'Cavaleiro')).toMatchObject({
      maxPersonas: 2,
      source: 'mesa',
    });
    expect(lists.classes.some((c) => c.name === 'Tocha')).toBe(false);
    expect(lists.all.classes.find((c) => c.name === 'Tocha')?.hidden).toBe(true);
    expect(lists.types.find((t) => t.name === 'Som')).toMatchObject({
      icon: 'wind',
      source: 'mesa',
    });
    expect(lists.statuses.find((s) => s.nome === 'Sangrando')).toMatchObject({
      categoria: 'Misto',
      recuperacao: 50,
      efeitos: { danoPorTurnoPct: 10 },
    });
  });

  it('a hidden custom item stays in "all" but not in the pickable list', () => {
    const lists = mergeLists([
      row({ kind: 'tipo', key: 'mesa-som', hidden: true, data: { nome: 'Som' } }),
    ]);
    expect(lists.types.some((t) => t.key === 'mesa-som')).toBe(false);
    expect(lists.all.types.some((t) => t.key === 'mesa-som')).toBe(true);
  });
});

describe('parseEffects', () => {
  it('keeps only known numeric fields', () => {
    expect(
      parseEffects({
        attr: { FOR: -1, XYZ: 3, AGI: 0 },
        esquivaDado: -1,
        movimentoMult: 1,
        foo: 'bar',
      }),
    ).toEqual({ attr: { FOR: -1 }, esquivaDado: -1 });
    expect(parseEffects('lixo')).toEqual({});
    expect(parseEffects({ semEsquiva: true, movimentoMult: 0.5 })).toEqual({
      semEsquiva: true,
      movimentoMult: 0.5,
    });
  });
});

describe('slugKey', () => {
  it('makes a stable key from a name', () => {
    expect(slugKey('Sangrando Muito!')).toBe('mesa-sangrando-muito');
    expect(slugKey('Ação')).toBe('mesa-acao');
    expect(slugKey('***')).toBe('mesa-item');
  });
});
