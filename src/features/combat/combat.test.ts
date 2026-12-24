import { describe, expect, it } from 'vitest';
import { derive } from '../sheet/derived';
import { newBuff, newStatus, normalizeSheet } from '../sheet/schema';
import {
  reduceDamage,
  applyHp,
  endLuck,
  endOfTurnPatches,
  enemyNames,
  loseMarker,
  markersLeft,
  toggleMarker,
  nextTurn,
  previousTurn,
  sortEntries,
  startLuck,
  turnAfterRemoving,
} from './combat';

const e = (id: string, init: number | null, agi = 0, tie = 0.5) => ({ id, init, agi, tie });

describe('initiative order', () => {
  it('highest first, ties by AGI then the tiebreak, unrolled last', () => {
    const order = sortEntries([
      e('a', 10, 1),
      e('b', null, 5),
      e('c', 14),
      e('d', 10, 3),
      e('e', 10, 3, 0.9),
    ]);
    expect(order.map((x) => x.id)).toEqual(['c', 'e', 'd', 'a', 'b']);
  });
});

describe('turns', () => {
  const order = [
    { id: 'a', defeated: false },
    { id: 'b', defeated: true },
    { id: 'c', defeated: false },
  ];

  it('starts with the first one standing, in round 1', () => {
    expect(nextTurn(order, null, 0)).toEqual({ turn: 'a', round: 1 });
  });

  it('skips the defeated and wraps into a new round', () => {
    expect(nextTurn(order, 'a', 1)).toEqual({ turn: 'c', round: 1 });
    expect(nextTurn(order, 'c', 1)).toEqual({ turn: 'a', round: 2 });
  });

  it('goes back', () => {
    expect(previousTurn(order, 'c', 2)).toEqual({ turn: 'a', round: 2 });
    expect(previousTurn(order, 'a', 2)).toEqual({ turn: 'c', round: 1 });
    expect(previousTurn(order, 'a', 1)).toEqual({ turn: 'a', round: 1 });
  });

  it('nobody left standing', () => {
    expect(nextTurn([{ id: 'x', defeated: true }], 'x', 3)).toEqual({ turn: null, round: 3 });
  });
});

describe('end of turn', () => {
  it('buffs and conditions lose a round; the last round removes them', () => {
    const sheet = normalizeSheet({});
    sheet.ficha.buffs = [
      { ...newBuff('FOR', 2, 'Tarukaja'), duracao: 3 },
      { ...newBuff('AGI', 1, 'Sukukaja'), duracao: 1 },
      { ...newBuff('TEC', 1, 'Fixo'), duracao: null },
    ];
    sheet.ficha.status = [{ ...newStatus('medo', 'Medo'), rodadas: 1 }];
    const { patches, ended } = endOfTurnPatches(sheet);
    const buffs = patches.find((p) => p.path.join('.') === 'ficha.buffs')!.value as {
      nome: string;
      duracao: number | null;
    }[];
    expect(buffs.map((b) => [b.nome, b.duracao])).toEqual([
      ['Tarukaja', 2],
      ['Fixo', null],
    ]);
    expect(patches.find((p) => p.path.join('.') === 'ficha.status')!.value).toEqual([]);
    expect(ended).toEqual(['Sukukaja', 'Medo']);
  });

  it('nothing to change → no patches', () => {
    expect(endOfTurnPatches(normalizeSheet({})).patches).toEqual([]);
  });
});

describe('Luck Charges in combat', () => {
  it('top up to SOR at the start; extras vanish at the end', () => {
    const sheet = normalizeSheet({});
    sheet.ficha.combate.SOR.base = 4;
    sheet.ficha.vitais.cargasSorte = 1;
    const { patch, before } = startLuck(sheet, derive(sheet));
    expect(before).toBe(1);
    expect(patch).toEqual({ path: ['ficha', 'vitais', 'cargasSorte'], value: 4 });
    expect(endLuck(4, 1)).toBe(1); // spent nothing
    expect(endLuck(2, 1)).toBe(1); // spent temporary ones first
    expect(endLuck(0, 1)).toBe(0);
    expect(endLuck(3, null)).toBe(3);
  });

  it('no top-up when already at SOR', () => {
    const sheet = normalizeSheet({});
    sheet.ficha.vitais.cargasSorte = 2;
    expect(startLuck(sheet, derive(sheet)).patch).toBeNull();
  });
});

describe('helpers', () => {
  it('enemy HP', () => {
    expect(applyHp(20, 20, 7)).toBe(13);
    expect(applyHp(5, 20, -30)).toBe(20);
    expect(applyHp(null, 20, 25)).toBe(-5);
  });

  it('names copies', () => {
    expect(enemyNames('Pixie', 1)).toEqual(['Pixie']);
    expect(enemyNames('Pixie', 3)).toEqual(['Pixie A', 'Pixie B', 'Pixie C']);
  });

  it('loses the last marker', () => {
    expect(loseMarker([false, false, false])).toEqual([true, false, false]);
    expect(loseMarker([true, true, false])).toEqual([true, true, true]);
    expect(loseMarker([true, true, true])).toEqual([true, true, true]);
    expect(markersLeft([false, false, false])).toBe(3);
    expect(markersLeft([true, false, false])).toBe(2);
  });
});

describe('toggleMarker', () => {
  it('strikes progressively from the left', () => {
    expect(toggleMarker([false, false, false], 0)).toEqual([true, false, false]);
    expect(toggleMarker([false, false, false], 1)).toEqual([true, true, false]);
    expect(toggleMarker([false, false, false], 2)).toEqual([true, true, true]);
  });
  it('restores the clicked marker and everything after it', () => {
    expect(toggleMarker([true, true, true], 0)).toEqual([false, false, false]);
    expect(toggleMarker([true, true, true], 1)).toEqual([true, false, false]);
    expect(toggleMarker([true, true, true], 2)).toEqual([true, true, false]);
  });
});

describe('reduceDamage', () => {
  it('subtracts RD from damage, never below zero', () => {
    expect(reduceDamage(10, 3)).toBe(7);
    expect(reduceDamage(2, 5)).toBe(0);
  });
  it('lets healing and resistance-ignoring damage through', () => {
    expect(reduceDamage(-4, 3)).toBe(-4);
    expect(reduceDamage(10, 3, true)).toBe(10);
  });
});

describe('removing someone from the fight', () => {
  const order = [
    { id: 'a', defeated: false },
    { id: 'b', defeated: true },
    { id: 'c', defeated: false },
    { id: 'd', defeated: false },
  ];
  it('on their turn, the turn passes to the next one still standing', () => {
    expect(turnAfterRemoving(order, 'a', 'a', 2)).toEqual({ turn: 'c', round: 2 });
  });
  it('the last of the round hands over to the first of the next round', () => {
    expect(turnAfterRemoving(order, 'd', 'd', 2)).toEqual({ turn: 'a', round: 3 });
  });
  it("someone else leaving doesn't move the turn", () => {
    expect(turnAfterRemoving(order, 'c', 'a', 2)).toEqual({ turn: 'a', round: 2 });
  });
  it('the only one left: no turn', () => {
    expect(turnAfterRemoving([{ id: 'a', defeated: false }], 'a', 'a', 1)).toEqual({
      turn: null,
      round: 1,
    });
  });
});
