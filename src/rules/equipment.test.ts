import { describe, expect, it } from 'vitest';
import { addBonus, armorReduction, parseBonuses, weaponDamage } from './equipment';

const attrs = { FOR: 3, MAG: 4, TEC: 2, AGI: 1, VIT: 3, SOR: 2 };

describe('weapon damage', () => {
  it.each([
    ['FORd6 + 2', [3, 6], 2],
    ['FORd6 + 2SOR', [3, 6], 4],
    ['MAGd4 + 2AGI', [4, 4], 2],
    ['FORd12+5', [3, 12], 5],
    ['HABd10 + HAB + 5', [4, 10], 9], // HAB = the better of FOR and MAG
    ['FORd4+2TEC', [3, 4], 4],
  ] as const)('%s', (text, [n, sides], mod) => {
    expect(weaponDamage(text, attrs)).toEqual({
      terms: [{ n, sides, sign: 1 }],
      modifier: mod,
    });
  });

  it('not a formula', () => {
    expect(weaponDamage('', attrs)).toBeNull();
    expect(weaponDamage('Três espaços', attrs)).toBeNull();
  });
});

describe('armor damage reduction', () => {
  it.each([
    ['5', 5],
    ['VIT + 2', 5],
    ['2VIT', 6],
    ['3VIT', 9],
    ['VIT', 3],
  ])('%s', (text, rd) => expect(armorReduction(text, attrs)).toBe(rd));

  it('not a number', () => {
    expect(armorReduction('', attrs)).toBeNull();
    expect(armorReduction('muito', attrs)).toBeNull();
  });
});

describe('bonuses in the text', () => {
  it('attributes, PV, Energy, movement, social points', () => {
    const b = parseBonuses('+2 FOR, +2 MAG, +10 PV, +2 Lim. Energia, Mover + 2, +2 Pts. Charme');
    expect(b.attr).toEqual({ FOR: 2, MAG: 2 });
    expect(b.pv).toBe(10);
    expect(b.energia).toBe(2);
    expect(b.movimento).toBe(2);
    expect(b.social).toEqual({ charme: 2 });
  });

  it('negative values and damage reduction', () => {
    const b = parseBonuses('+3 Energia, -1 FOR, -1 MAG');
    expect(b.attr).toEqual({ FOR: -1, MAG: -1 });
    expect(b.energia).toBe(3);
    expect(parseBonuses('+2 Redução de Dano').rd).toBe(2);
    expect(parseBonuses('+4 Movimento').movimento).toBe(4);
  });

  it('requirements, and effects on a target are not bonuses', () => {
    expect(parseBonuses('Requer 3 FOR para ser utilizada').requerFor).toBe(3);
    expect(parseBonuses('Alvo recebe -2 FOR para sua próxima ação').attr).toEqual({});
    expect(parseBonuses('+2 em testes de esquiva').attr).toEqual({});
    expect(parseBonuses('Conjura Bufu (Tier I, Pg. 94)')).toEqual(parseBonuses(''));
    expect(parseBonuses('+1d6 dano para magias do Tipo Fogo').attr).toEqual({});
  });

  it('adds up', () => {
    const a = addBonus(parseBonuses('+1 FOR'), parseBonuses('+2 FOR, +5 PV'));
    expect(a.attr.FOR).toBe(3);
    expect(a.pv).toBe(5);
  });
});
