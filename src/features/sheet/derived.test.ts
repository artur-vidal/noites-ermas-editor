import { describe, expect, it } from 'vitest';
import { derive } from './derived';
import { emptyPersona, normalizeSheet, type Buff } from './schema';

const buff = (alvo: string, valor: number, ativo = true): Buff => ({
  id: `${alvo}${valor}`,
  nome: '',
  alvo,
  valor,
  ativo,
  duracao: null,
});

describe('derive with buffs', () => {
  it('sums active buffs into the attribute bonus and total', () => {
    const sheet = normalizeSheet({ ficha: { combate: { FOR: { base: 3 } } } });
    sheet.ficha.buffs = [buff('FOR', 2), buff('FOR', -1), buff('FOR', 5, false), buff('AGI', 1)];
    const d = derive(sheet);
    expect(d.attr.FOR).toEqual({ base: 3, buffs: 1, persona: 0, total: 4 });
    expect(d.attr.AGI.total).toBe(1);
    expect(d.buffTotals).toEqual({ FOR: 1, AGI: 1 });
  });

  it('adds buffs, Persona and base together, and buffs affect derived values', () => {
    const sheet = normalizeSheet({ ficha: { combate: { VIT: { base: 2 } } } });
    sheet.personas = [
      { ...emptyPersona(), bonusCombate: { ...emptyPersona().bonusCombate, VIT: 1 } },
    ];
    sheet.ficha.personaAtiva = 0;
    sheet.ficha.buffs = [buff('VIT', 1)];
    const d = derive(sheet);
    expect(d.attr.VIT.total).toBe(4);
    expect(d.pvMaxAuto).toBe(25 + (5 + 4) * 1);
  });

  it('social buffs raise the Grau, not the points', () => {
    const sheet = normalizeSheet({ ficha: { social: { charme: { pontos: 5 } } } });
    sheet.ficha.buffs = [buff('charme', 1)];
    expect(derive(sheet).social.charme).toMatchObject({
      points: 5,
      total: 5,
      baseTier: 1,
      buffs: 1,
      tier: 2,
    });
  });

  it('Persona social bonuses still add points', () => {
    const sheet = normalizeSheet({ ficha: { social: { charme: { pontos: 3 } } } });
    sheet.personas = [
      { ...emptyPersona(), bonusSocial: { ...emptyPersona().bonusSocial, charme: 4 } },
    ];
    sheet.ficha.personaAtiva = 0;
    expect(derive(sheet).social.charme).toMatchObject({ total: 7, baseTier: 1, tier: 1 });
  });

  it('caps the Grau between 0 and V', () => {
    const sheet = normalizeSheet({
      ficha: { social: { charme: { pontos: 80 }, coragem: { pontos: 0 } } },
    });
    sheet.ficha.buffs = [buff('charme', 2), buff('coragem', -1)];
    const d = derive(sheet);
    expect(d.social.charme.tier).toBe(5);
    expect(d.social.coragem.tier).toBe(0);
  });

  it('ignores buffs with unknown targets or no value', () => {
    const sheet = normalizeSheet({});
    sheet.ficha.buffs = [buff('futuro', 3), { ...buff('FOR', 1), valor: null }];
    expect(derive(sheet).attr.FOR.total).toBe(0);
  });
});

describe('dice formatting', () => {
  it('never shows negative dice pools and formats modifiers', async () => {
    const { pool, withModifier } = await import('./derived');
    expect(pool(-1)).toBe('0d6');
    expect(pool(3)).toBe('3d6');
    expect(withModifier('1d12', 2)).toBe('1d12 + 2');
    expect(withModifier('1d12', -1)).toBe('1d12 − 1');
    expect(withModifier('1d12', 0)).toBe('1d12');
  });
});
