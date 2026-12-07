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

  it('applies buffs to social skills and their tier', () => {
    const sheet = normalizeSheet({ ficha: { social: { charme: { pontos: 3 } } } });
    sheet.ficha.buffs = [buff('charme', 2)];
    expect(derive(sheet).social.charme).toMatchObject({ points: 3, buffs: 2, total: 5, tier: 1 });
  });

  it('ignores buffs with unknown targets or no value', () => {
    const sheet = normalizeSheet({});
    sheet.ficha.buffs = [buff('futuro', 3), { ...buff('FOR', 1), valor: null }];
    expect(derive(sheet).attr.FOR.total).toBe(0);
  });
});
