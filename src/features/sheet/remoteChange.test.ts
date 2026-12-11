import { describe, expect, it } from 'vitest';
import { changedAt } from './remoteChange';

const change = (before: unknown, after: unknown) => ({ seq: 1, by: 'gm', before, after });

describe('changedAt', () => {
  it('compares the value at the path, deeply', () => {
    const c = change(
      { ficha: { vitais: { pvAtual: 30 }, buffs: [{ v: 1 }] } },
      { ficha: { vitais: { pvAtual: 22 }, buffs: [{ v: 1 }] } },
    );
    expect(changedAt(c, ['ficha', 'vitais', 'pvAtual'])).toBe(true);
    expect(changedAt(c, ['ficha', 'buffs'])).toBe(false);
    expect(changedAt(c, ['ficha', 'nada'])).toBe(false);
  });
  it('a field that appears counts as changed', () => {
    expect(changedAt(change({}, { a: { b: 1 } }), ['a', 'b'])).toBe(true);
  });
});
