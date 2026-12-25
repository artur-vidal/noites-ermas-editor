import { describe, expect, it } from 'vitest';
import { groupChips } from './chips';

describe('groupChips', () => {
  it('shows equal chips once, with how many', () => {
    const buff = (key: string) => ({ key, text: 'Modo Orgulho +2 (2)', tone: 'buff' as const });
    expect(
      groupChips([
        buff('a'),
        { key: 'c', text: 'Congelado (2)', tone: 'cond' },
        buff('b'),
        buff('d'),
      ]),
    ).toEqual([
      { key: 'a', text: 'Modo Orgulho +2 (2) ×3', tone: 'buff' },
      { key: 'c', text: 'Congelado (2)', tone: 'cond' },
    ]);
  });
  it('keeps chips with the same text but another tone apart', () => {
    expect(
      groupChips([
        { key: 'a', text: 'X +1', tone: 'buff' },
        { key: 'b', text: 'X +1', tone: 'cond' },
      ]),
    ).toHaveLength(2);
  });
});
