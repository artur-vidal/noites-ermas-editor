import { formulaVars } from './equipment';
import { describe, expect, it } from 'vitest';
import {
  addToTray,
  critLimit,
  formatTerms,
  outcomeOf,
  parseExpression,
  riskTerms,
  type RolledTerm,
} from './dice';

describe('parseExpression', () => {
  it('reads dice and numbers', () => {
    expect(parseExpression('2d6 + 1d4 - 3')).toEqual({
      terms: [
        { n: 2, sides: 6, sign: 1 },
        { n: 1, sides: 4, sign: 1 },
      ],
      modifier: -3,
    });
  });

  it('uses attributes as the dice count (FORd10+2)', () => {
    expect(parseExpression('FORd10+2', { FOR: 4 })).toEqual({
      terms: [{ n: 4, sides: 10, sign: 1 }],
      modifier: 2,
    });
    expect(parseExpression('1d12 + agi', { AGI: 3 }).modifier).toBe(3);
  });

  it('reads HAB (the better of FOR and MAG) from the formula variables', () => {
    const vars = formulaVars({ FOR: 2, TEC: 1, VIT: 1, MAG: 5, AGI: 1, SOR: 1 });
    expect(parseExpression('HABd6 + HAB', vars)).toEqual({
      terms: [{ n: 5, sides: 6, sign: 1 }],
      modifier: 5,
    });
  });

  it('accepts "d20", the typographic minus and subtracted dice', () => {
    expect(parseExpression('d20 − d4')).toEqual({
      terms: [
        { n: 1, sides: 20, sign: 1 },
        { n: 1, sides: 4, sign: -1 },
      ],
      modifier: 0,
    });
  });

  it.each(['', '2d7', 'abc', '2d6+', 'XYZd6', '300d6'])('refuses %j', (expr) => {
    expect(() => parseExpression(expr, { FOR: 2 })).toThrow();
  });
});

describe('formatTerms', () => {
  it('writes the notation back', () => {
    expect(
      formatTerms(
        [
          { n: 3, sides: 6, sign: 1 },
          { n: 1, sides: 4, sign: -1 },
        ],
        2,
      ),
    ).toBe('3d6 − 1d4 + 2');
    expect(formatTerms([], -1)).toBe('−1');
    expect(formatTerms([])).toBe('0');
  });
});

describe('tray', () => {
  it('groups equal dice and removes at zero', () => {
    let tray = addToTray([], 6);
    tray = addToTray(tray, 20);
    tray = addToTray(tray, 6);
    expect(tray).toEqual([
      { n: 2, sides: 6, sign: 1 },
      { n: 1, sides: 20, sign: 1 },
    ]);
    expect(addToTray(addToTray(tray, 20, -1), 6, -2)).toEqual([]);
  });
});

describe('book rules', () => {
  it('risk die: once added, once subtracted', () => {
    expect(riskTerms(0)).toEqual([]);
    expect(riskTerms(6).map((t) => t.sign)).toEqual([1, -1]);
  });

  it('critical: 1–2 on a d10, Margem +1 makes it 3', () => {
    expect(critLimit(0)).toBe(2);
    expect(critLimit(1)).toBe(3);
    expect(critLimit(-5)).toBe(0);
  });

  const d = (values: number[], sides = 10): RolledTerm[] => [{ sides, sign: 1, tag: '', values }];

  it('reads outcomes', () => {
    expect(outcomeOf({ kind: 'critico', dice: d([3]), total: 3, meta: { limite: 3 } })).toEqual({
      kind: 'crit',
      ok: true,
    });
    expect(outcomeOf({ kind: 'critico', dice: d([4]), total: 4, meta: { limite: 3 } })?.ok).toBe(
      false,
    );
    expect(outcomeOf({ kind: 'teste', dice: [], total: 6, meta: { dificuldade: 3 } })).toEqual({
      kind: 'test',
      ok: true,
      by: 3,
    });
    expect(outcomeOf({ kind: 'teste', dice: [], total: -2, meta: { dificuldade: 4 } })?.ok).toBe(
      false,
    );
    expect(outcomeOf({ kind: 'livre', dice: [], total: 5, meta: {} })).toBeNull();
    // Death's Door: above VIT loses a marker.
    expect(outcomeOf({ kind: 'livre', dice: [], total: 4, meta: { perdeAcima: 3 } })).toEqual({
      kind: 'death',
      ok: false,
    });
    expect(outcomeOf({ kind: 'livre', dice: [], total: 3, meta: { perdeAcima: 3 } })?.ok).toBe(
      true,
    );
  });
});
