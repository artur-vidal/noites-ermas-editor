import { describe, expect, it } from 'vitest';
import { initiativeBonus, maxEnergy, maxHp, movement, socialTier } from './formulas';

describe('combat formulas', () => {
  it('computes max HP', () => {
    expect(maxHp(3, 1)).toBe(33);
    expect(maxHp(5, 4)).toBe(65);
  });

  it('computes max energy rounding down', () => {
    expect(maxEnergy(3, 1)).toBe(3);
    expect(maxEnergy(3, 5)).toBe(5);
  });

  it('derives initiative and movement from AGI', () => {
    expect(initiativeBonus(4)).toBe(4);
    expect(movement(4)).toBe(7);
  });
});

describe('socialTier', () => {
  it.each([
    [0, 0],
    [4, 0],
    [5, 1],
    [14, 1],
    [15, 2],
    [29, 2],
    [30, 3],
    [54, 3],
    [55, 4],
    [79, 4],
    [80, 5],
    [200, 5],
  ])('%i points → tier %i', (points, tier) => {
    expect(socialTier(points)).toBe(tier);
  });
});
