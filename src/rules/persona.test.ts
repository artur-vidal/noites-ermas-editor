import { describe, expect, it } from 'vitest';
import { bonusRestrictionViolations, isBonusLevel, parseTier, personaWarnings } from './persona';

describe('parseTier', () => {
  it.each([
    ['III', 3],
    ['3', 3],
    ['Tier 2', 2],
    ['Grau IV', 4],
    ['v', 5],
    ['', null],
    ['Passiva', null],
  ])('%s → %s', (input, tier) => {
    expect(parseTier(input)).toBe(tier);
  });
});

describe('skill bonus restriction (book example)', () => {
  it.each([
    [{ FOR: 1 }, []],
    [{ FOR: 2 }, ['FOR']],
    [{ FOR: 1, VIT: 1 }, []],
    [{ FOR: 2, VIT: 2 }, []],
    [{ FOR: 3, VIT: 2 }, ['FOR']],
  ])('%j → %j', (bonuses, bad) => {
    expect(bonusRestrictionViolations(bonuses)).toEqual(bad);
  });

  it('social bonuses come in steps of 4', () => {
    expect(bonusRestrictionViolations({ charme: 4 }, 4)).toEqual([]);
    expect(bonusRestrictionViolations({ charme: 8 }, 4)).toEqual(['charme']);
  });
});

describe('personaWarnings', () => {
  const base = { tipos: [], resistencias: {}, bonusCombate: {}, bonusSocial: {} };

  it('limits Types (4 for Emergentes)', () => {
    const p = { ...base, tipos: ['Fogo', 'Gelo', 'Vento', 'Raio'] };
    expect(personaWarnings(p, 'Carta-Coringa')).toHaveLength(1);
    expect(personaWarnings(p, 'Emergente')).toHaveLength(0);
  });

  it('flags a weakness in one of its own Types', () => {
    const p = { ...base, tipos: ['Fogo'], resistencias: { fogo: 'Fraco' } };
    expect(personaWarnings(p, '')[0]).toContain('Fraco em Fogo');
  });

  it('marks every third level as a bonus level', () => {
    expect([1, 2, 3, 4, 6, 9].map(isBonusLevel)).toEqual([false, false, true, false, true, true]);
  });
});
