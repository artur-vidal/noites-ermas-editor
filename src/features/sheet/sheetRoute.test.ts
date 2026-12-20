import { describe, expect, it } from 'vitest';
import { NPC_SHEETS, PLAYER_SHEETS, sheetBaseOf, sheetHref } from './sheetRoute';

describe('sheet routes', () => {
  it('keeps NPC sheets under the GM pages', () => {
    expect(sheetHref('abc')).toBe('/ficha/abc/ficha');
    expect(sheetHref('abc', 'persona', true)).toBe('/mestre/fichas-npc/abc/persona');
  });

  it('tells which base a page is on', () => {
    expect(sheetBaseOf('/mestre/fichas-npc/abc/combate')).toBe(NPC_SHEETS);
    expect(sheetBaseOf('/ficha/abc/combate')).toBe(PLAYER_SHEETS);
    expect(sheetBaseOf('/mestre/fichas-npcx/abc')).toBe(PLAYER_SHEETS);
  });
});
