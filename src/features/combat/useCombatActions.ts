import { useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import type { StatusDef } from '../../rules/statuses';
import type { RollRow } from '../../rules/dice';
import { useGameLists } from '../campaign/gameListsContext';
import { resetPatches } from '../sheet/classUses';
import { derive, type Derived } from '../sheet/derived';
import { normalizeSheet, type Sheet } from '../sheet/schema';
import type { Patch } from '../sheet/sync';
import type { PartyRow } from '../gm/useParty';
import {
  endLuck,
  endOfTurnPatches,
  enemyNames,
  loseMarker,
  markersLeft,
  nextTurn,
  previousTurn,
  sortEntries,
  startLuck,
  turnAfterRemoving,
  reduceDamage,
  tickRounds,
  type CombatEntry,
  type CombatState,
  type EnemySheet,
  type NpcStatus,
} from './combat';
import { useCombat } from './combatContext';

export interface NewEnemy {
  name: string;
  count: number;
  hp: number | null;
  agi: number;
  nivel: number | null;
  hidden: boolean;
  ficha?: EnemySheet;
}

function sheetOf(row: PartyRow, statuses: StatusDef[]): { sheet: Sheet; d: Derived; name: string } {
  const sheet = normalizeSheet(row.data);
  return { sheet, d: derive(sheet, statuses), name: sheet.ficha.identidade.personagem || row.name };
}

async function patchCharacter(id: string, patches: Patch[]): Promise<string | null> {
  if (!supabase || patches.length === 0) return null;
  const { error } = await supabase.rpc('patch_character', { p_id: id, p_patches: patches });
  return error ? error.message : null;
}

/** Statuses that may wear off at the end of the turn (the book's recovery chance). */
function recoveryNotes(names: { nome: string; key?: string }[], statuses: StatusDef[]): string[] {
  return names.flatMap((s) => {
    const def = statuses.find((d) => d.key === s.key || d.nome === s.nome);
    return def?.recuperacao ? [`${def.nome}: ${def.recuperacao}% de se recuperar`] : [];
  });
}

/** Everything the GM does in the tracker. Each returns lines for the page's log. */
export function useCombatActions(party: PartyRow[] | null) {
  const { state, entries, patchEntries, patchState } = useCombat();
  const { statuses } = useGameLists();

  const rowOf = useCallback(
    (characterId: string | null) => party?.find((r) => r.id === characterId) ?? null,
    [party],
  );

  const updateEntry = useCallback(
    async (id: string, change: Partial<CombatEntry>) => {
      patchEntries((l) => l.map((e) => (e.id === id ? { ...e, ...change } : e)));
      await supabase?.from('combat_entries').update(change).eq('id', id);
    },
    [patchEntries],
  );

  const setState = useCallback(
    async (change: Partial<CombatState>) => {
      patchState((s) => (s ? { ...s, ...change } : s));
      await supabase?.from('combat_state').update(change).eq('id', 1);
    },
    [patchState],
  );

  async function addCharacters(rows: PartyRow[], topUpLuck: boolean): Promise<string[]> {
    if (!supabase) return [];
    const log: string[] = [];
    const inserts = [];
    for (const row of rows) {
      if (entries.some((e) => e.character_id === row.id)) continue;
      const { sheet, d, name } = sheetOf(row, statuses);
      let before: number | null = null;
      if (topUpLuck) {
        const luck = startLuck(sheet, d);
        if (luck.patch) {
          const err = await patchCharacter(row.id, [luck.patch]);
          if (!err) {
            before = luck.before;
            log.push(`${name}: Cargas de Sorte ${luck.before} → ${String(luck.patch.value)}`);
          }
        }
      }
      inserts.push({
        kind: 'pc',
        character_id: row.id,
        name,
        agi: d.attr.AGI.total,
        data: { sorteAntes: before },
      });
    }
    if (inserts.length) {
      const { data, error } = await supabase.from('combat_entries').insert(inserts).select();
      if (error) log.push(`Erro: ${error.message}`);
      else patchEntries((l) => [...l, ...(data as CombatEntry[])]);
    }
    return log;
  }

  async function addEnemies(e: NewEnemy): Promise<string[]> {
    if (!supabase) return [];
    const rows = enemyNames(e.name, e.count).map((name) => ({
      kind: 'npc',
      name,
      agi: e.agi,
      hp: e.hp,
      hp_max: e.hp,
      hidden: e.hidden,
      data: { nivel: e.nivel, status: [], ...(e.ficha ? { ficha: e.ficha } : {}) },
    }));
    const { data, error } = await supabase.from('combat_entries').insert(rows).select();
    if (error) return [`Erro: ${error.message}`];
    patchEntries((l) => [...l, ...(data as CombatEntry[])]);
    return [`Inimigo(s): ${rows.map((r) => r.name).join(', ')}`];
  }

  async function duplicate(entry: CombatEntry): Promise<void> {
    if (!supabase) return;
    const { data } = await supabase
      .from('combat_entries')
      .insert({
        kind: 'npc',
        name: `${entry.name} (2)`,
        agi: entry.agi,
        hp: entry.hp_max,
        hp_max: entry.hp_max,
        hidden: entry.hidden,
        data: { ...entry.data, status: [] },
      })
      .select();
    if (data) patchEntries((l) => [...l, ...(data as CombatEntry[])]);
  }

  /** Takes someone out of the fight; on their turn, the turn passes to the next one. */
  async function remove(id: string): Promise<string[]> {
    const order = sortEntries(entries);
    const gone = order.find((e) => e.id === id);
    const log: string[] = [];
    if (state?.active && state.turn === id && state.round > 0) {
      const n = turnAfterRemoving(order, id, state.turn, state.round);
      await setState(n);
      if (n.round !== state.round) log.push(`Rodada ${n.round}`);
      const who = order.find((e) => e.id === n.turn);
      if (who) log.push(`Vez de ${who.name}`);
    } else if (state?.turn === id) {
      await setState({ turn: null });
    }
    patchEntries((l) => l.filter((e) => e.id !== id));
    await supabase?.from('combat_entries').delete().eq('id', id);
    if (gone) log.unshift(`${gone.name} saiu do combate.`);
    return log;
  }

  async function start(rows: PartyRow[], topUpLuck: boolean): Promise<string[]> {
    const log = await addCharacters(rows, topUpLuck);
    await setState({ active: true, round: 0, turn: null, started_at: new Date().toISOString() });
    return ['Combate iniciado: rolem a iniciativa.', ...log];
  }

  /** Rolls 1d12 + AGI for every enemy without initiative (secret rolls, in the dice log). */
  async function rollEnemyInitiative(): Promise<string[]> {
    if (!supabase) return [];
    const log: string[] = [];
    for (const e of entries.filter((x) => x.kind === 'npc' && x.init === null)) {
      const { data, error } = await supabase.rpc('roll_dice', {
        p_character: null,
        p_kind: 'iniciativa',
        p_label: `Iniciativa: ${e.name}`,
        p_terms: [{ n: 1, sides: 12, sign: 1 }],
        p_modifier: e.agi,
        p_luck: 0,
        p_meta: {},
        p_secret: true,
      });
      if (error || !data) {
        log.push(`${e.name}: erro — ${error?.message}`);
        continue;
      }
      const total = (data as RollRow).total;
      await updateEntry(e.id, { init: total });
      log.push(`${e.name}: iniciativa ${total}`);
    }
    return log;
  }

  /** The GM rolls a character's initiative for them (public; the trigger fills the slot). */
  async function rollCharacterInitiative(entry: CombatEntry): Promise<string[]> {
    const row = rowOf(entry.character_id);
    if (!supabase || !row) return [];
    const { d, name } = sheetOf(row, statuses);
    const { data, error } = await supabase.rpc('roll_dice', {
      p_character: row.id,
      p_kind: 'iniciativa',
      p_label: 'Iniciativa',
      p_terms: [{ n: 1, sides: 12, sign: 1 }],
      p_modifier: d.iniciativa,
      p_luck: 0,
      p_meta: {},
      p_secret: false,
    });
    if (error || !data) return [`${name}: erro — ${error?.message}`];
    const total = (data as RollRow).total;
    patchEntries((l) =>
      l.map((e) => (e.id === entry.id && e.init === null ? { ...e, init: total } : e)),
    );
    return [`${name}: iniciativa ${total}`];
  }

  /** End the current turn (count down its effects) and pass to the next. */
  async function next(tick: boolean): Promise<string[]> {
    if (!state) return [];
    const order = sortEntries(entries);
    const log: string[] = [];
    const current = order.find((e) => e.id === state.turn);
    if (tick && current) {
      if (current.kind === 'pc') {
        const row = rowOf(current.character_id);
        if (row) {
          const { sheet, name } = sheetOf(row, statuses);
          const { patches, ended } = endOfTurnPatches(sheet);
          const err = await patchCharacter(row.id, patches);
          if (err) log.push(`${name}: erro — ${err}`);
          if (ended.length) log.push(`${name}: acabou ${ended.join(', ')}`);
          const notes = recoveryNotes(
            sheet.ficha.status.filter((s) => s.ativo),
            statuses,
          );
          if (notes.length) log.push(`${name}, fim do turno — ${notes.join('; ')}`);
        }
      } else {
        const list = current.data.status ?? [];
        const t = tickRounds<NpcStatus>(
          list,
          (s) => s.rodadas,
          (s, n) => ({ ...s, rodadas: n }),
        );
        if (t.changed) await updateEntry(current.id, { data: { ...current.data, status: t.list } });
        if (t.ended.length)
          log.push(`${current.name}: acabou ${t.ended.map((s) => s.nome).join(', ')}`);
        const notes = recoveryNotes(list, statuses);
        if (notes.length) log.push(`${current.name}, fim do turno — ${notes.join('; ')}`);
      }
    }
    const n = nextTurn(order, state.turn, state.round);
    await setState(n);
    const who = order.find((e) => e.id === n.turn);
    if (n.round !== state.round) log.unshift(`Rodada ${n.round}`);
    if (who) log.push(`Vez de ${who.name}`);
    return log;
  }

  async function back(): Promise<void> {
    if (!state) return;
    await setState(previousTurn(sortEntries(entries), state.turn, state.round));
  }

  /** Damage (positive) or healing (negative) to a character, through their sheet. */
  /** Damage (amount > 0) is cut by the character's RD unless `ignoreRd`; healing is negative. */
  async function hurtCharacter(
    entry: CombatEntry,
    raw: number,
    ignoreRd = false,
  ): Promise<string[]> {
    const row = rowOf(entry.character_id);
    if (!row) return [];
    const { sheet, d, name } = sheetOf(row, statuses);
    const amount = reduceDamage(raw, d.reducaoDano, ignoreRd);
    const pv = sheet.ficha.vitais.pvAtual ?? d.pvMax;
    const now = amount < 0 ? Math.min(d.pvMax, pv - amount) : pv - amount;
    const err = await patchCharacter(row.id, [
      { path: ['ficha', 'vitais', 'pvAtual'], value: now },
    ]);
    if (err) return [`${name}: erro — ${err}`];
    const cut = raw > 0 && amount !== raw ? ` (${raw} − RD ${raw - amount})` : '';
    const through = raw > 0 && ignoreRd && d.reducaoDano > 0 ? ' (ignorando a RD)' : '';
    const lines = [
      `${name}: ${amount >= 0 ? `−${amount}` : `+${-amount}`} PV${cut}${through} → ${now}`,
    ];
    if (pv > 0 && now <= 0) {
      lines.push(
        `${name} entrou em Portas da Morte: perde até 5 de Energia e todos os buffs/condições.`,
      );
    }
    return lines;
  }

  async function hurtEnemy(entry: CombatEntry, hp: number): Promise<string[]> {
    const defeated = hp <= 0;
    await updateEntry(entry.id, { hp, defeated });
    const lines = [`${entry.name}: PV ${entry.hp ?? '—'} → ${hp}`];
    if (defeated && !entry.defeated) lines.push(`${entry.name} foi derrotado.`);
    return lines;
  }

  /** Death's Door: 1d12; above VIT loses a marker (applied to the sheet). */
  async function deathsDoor(entry: CombatEntry): Promise<string[]> {
    const row = rowOf(entry.character_id);
    if (!supabase || !row) return [];
    const { sheet, d, name } = sheetOf(row, statuses);
    const vit = d.attr.VIT.total;
    const { data, error } = await supabase.rpc('roll_dice', {
      p_character: row.id,
      p_kind: 'livre',
      p_label: 'Portas da Morte',
      p_terms: [{ n: 1, sides: 12, sign: 1 }],
      p_modifier: 0,
      p_luck: 0,
      p_meta: { perdeAcima: vit },
      p_secret: false,
    });
    if (error || !data) return [`${name}: erro — ${error?.message}`];
    const total = (data as RollRow).total;
    if (total <= vit) return [`${name}: Portas da Morte, 1d12 = ${total} (VIT ${vit}) → resistiu`];
    const marks = loseMarker(sheet.ficha.vitais.marcadores);
    await patchCharacter(row.id, [{ path: ['ficha', 'vitais', 'marcadores'], value: marks }]);
    const left = markersLeft(marks);
    return [
      `${name}: Portas da Morte, 1d12 = ${total} (VIT ${vit}) → perde um marcador (${left} restante${left === 1 ? '' : 's'})`,
      ...(left === 0 ? [`${name} perdeu todos os marcadores.`] : []),
    ];
  }

  /** Ends the fight: temporary Luck goes away, "por combate" powers come back, entries cleared. */
  async function end(opts: { resetUses: boolean }): Promise<string[]> {
    if (!supabase) return [];
    const log: string[] = ['Combate encerrado.'];
    for (const e of entries.filter((x) => x.kind === 'pc')) {
      const row = rowOf(e.character_id);
      if (!row) continue;
      const { sheet, d, name } = sheetOf(row, statuses);
      const patches: Patch[] = [];
      const luckNow = sheet.ficha.vitais.cargasSorte ?? 0;
      const luckAfter = endLuck(luckNow, e.data.sorteAntes);
      if (luckAfter !== luckNow) {
        patches.push({ path: ['ficha', 'vitais', 'cargasSorte'], value: luckAfter });
      }
      if (opts.resetUses) patches.push(...resetPatches(sheet, 'combate', d));
      const err = await patchCharacter(row.id, patches);
      log.push(
        err
          ? `${name}: erro — ${err}`
          : `${name}: ${luckAfter !== luckNow ? `Cargas de Sorte ${luckNow} → ${luckAfter}; ` : ''}${patches.length} ajuste(s)`,
      );
      if ((sheet.ficha.vitais.pvAtual ?? 1) === 0)
        log.push(`${name} terminou com 0 PV: desmaiado.`);
    }
    patchEntries(() => []);
    await supabase.from('combat_entries').delete().not('id', 'is', null);
    await setState({ active: false, round: 0, turn: null, started_at: null });
    return log;
  }

  return {
    rowOf,
    updateEntry,
    addCharacters,
    addEnemies,
    duplicate,
    remove,
    start,
    rollEnemyInitiative,
    rollCharacterInitiative,
    next,
    back,
    hurtCharacter,
    hurtEnemy,
    deathsDoor,
    end,
  };
}
