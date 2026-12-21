import { describe, expect, it } from 'vitest';
import { moveNpc, sheetOfNpc, type NpcSheet } from './npcSheets';

const sheet = (id: string, npc_ids: string[] = []): NpcSheet => ({
  id,
  name: id,
  npc_ids,
  updated_at: '',
  classe: null,
  nivel: null,
});

describe('NPC sheets', () => {
  const list = [sheet('gangue', ['a', 'b']), sheet('chefe', ['c']), sheet('livre')];

  it('finds the sheet an NPC uses', () => {
    expect(sheetOfNpc(list, 'b')?.id).toBe('gangue');
    expect(sheetOfNpc(list, 'c')?.id).toBe('chefe');
    expect(sheetOfNpc(list, 'x')).toBeUndefined();
  });

  it('moves an NPC to another sheet, which keeps its other NPCs', () => {
    const moved = moveNpc(list, 'b', 'chefe');
    expect(moved.map((s) => s.npc_ids)).toEqual([['a'], ['c', 'b'], []]);
  });

  it('unlinks an NPC, and leaves the list alone when nothing changes', () => {
    expect(moveNpc(list, 'c', null).map((s) => s.npc_ids)).toEqual([['a', 'b'], [], []]);
    const same = moveNpc(list, 'a', 'gangue');
    same.forEach((s, i) => expect(s).toBe(list[i]));
  });
});
