import { describe, expect, it } from 'vitest';
import {
  academicWelfare,
  FEAT_LEVELS,
  gainsUpTo,
  LEVELS,
  levelForExp,
  nextLevelExp,
  socialTitle,
} from './tables';

describe('level table', () => {
  it('matches the book', () => {
    expect(LEVELS).toHaveLength(20);
    expect(LEVELS[1]).toEqual({ level: 2, exp: 300, social: 1, combat: 0, feat: true });
    expect(LEVELS[2]).toEqual({ level: 3, exp: 900, social: 2, combat: 1, feat: false });
    expect(LEVELS[5]).toEqual({ level: 6, exp: 4500, social: 1, combat: 1, feat: true });
    expect(LEVELS[19]).toEqual({ level: 20, exp: 57000, social: 1, combat: 0, feat: true });
  });

  it.each([
    [null, 1],
    [0, 1],
    [299, 1],
    [300, 2],
    [899, 2],
    [900, 3],
    [4500, 6],
    [56999, 19],
    [57000, 20],
    [999999, 20],
  ])('EXP %s → level %i', (exp, level) => {
    expect(levelForExp(exp)).toBe(level);
  });

  it('knows the EXP for the next level', () => {
    expect(nextLevelExp(1)).toBe(300);
    expect(nextLevelExp(19)).toBe(57000);
    expect(nextLevelExp(20)).toBeNull();
  });

  it('sums gains like the book examples', () => {
    // Level 2: +1 social, a Feito. Level 5: +2 social. Level 6: +1 social, Feito, +1 combat.
    expect(gainsUpTo(1)).toEqual({ social: 0, combat: 0, feats: 0 });
    expect(gainsUpTo(2)).toEqual({ social: 1, combat: 0, feats: 1 });
    expect(gainsUpTo(6)).toEqual({ social: 1 + 2 + 1 + 2 + 1, combat: 2, feats: 3 });
    expect(gainsUpTo(20).feats).toBe(10);
    expect(FEAT_LEVELS).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
  });
});

describe('social titles and income', () => {
  it('gives the title for each Grau', () => {
    expect(socialTitle('conhecimento', 0)).toBe('Preguiçoso');
    expect(socialTitle('coragem', 5)).toBe('Fodão');
    expect(socialTitle('charme', 9)).toBe('Debonair');
  });

  it('academic welfare follows the yield table', () => {
    expect(academicWelfare(0, 1)).toBe(1.25);
    expect(academicWelfare(1, 1)).toBe(2.5);
    expect(academicWelfare(2, 3)).toBe(5);
    expect(academicWelfare(3, 3)).toBe(7.5);
    expect(academicWelfare(4, 4)).toBe(12.5);
  });
});
