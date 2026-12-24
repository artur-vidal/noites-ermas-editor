/**
 * Combat tracker rules (Parte VII): initiative order, turns and rounds, round-based effects
 * ending, temporary Luck Charges. Pure functions; the page writes the results.
 */
import type { Derived } from '../sheet/derived';
import type { Sheet } from '../sheet/schema';
import type { Patch } from '../sheet/sync';

export interface NpcStatus {
  id: string;
  nome: string;
  /** Rounds left; null = until removed. */
  rodadas: number | null;
}

export interface EnemySheet {
  tipos: string[];
  resistencias: Record<string, string>;
  atributos: Record<string, number>;
  habilidades: { nome: string; texto: string }[];
  /** Copied from one of the GM's NPC sheets (its id): the card links back to it. */
  fichaNpc?: string;
}

export interface CombatEntry {
  id: string;
  kind: 'pc' | 'npc';
  character_id: string | null;
  name: string;
  init: number | null;
  agi: number;
  tie: number;
  hp: number | null;
  hp_max: number | null;
  hidden: boolean;
  defeated: boolean;
  data: {
    nivel?: number | null;
    notas?: string;
    status?: NpcStatus[];
    sorteAntes?: number | null;
    /** From the bestiary: what the GM needs at hand during the fight. */
    ficha?: EnemySheet;
  };
  created_at: string;
}

export interface PublicEntry {
  id: string;
  name: string;
  kind: 'pc' | 'npc';
  character_id: string | null;
  init: number | null;
  defeated: boolean;
}

export interface CombatState {
  active: boolean;
  round: number;
  turn: string | null;
  public_order: PublicEntry[];
  started_at: string | null;
  updated_at: string;
}

/** Highest initiative first; ties: higher AGI, then the random tiebreak. Unrolled go last. */
export function sortEntries<T extends Pick<CombatEntry, 'init' | 'agi' | 'tie'>>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    if (a.init === null || b.init === null) {
      if (a.init === b.init) return b.agi - a.agi || b.tie - a.tie;
      return a.init === null ? 1 : -1;
    }
    return b.init - a.init || b.agi - a.agi || b.tie - a.tie;
  });
}

/**
 * Who acts next. Defeated entries are skipped (characters in Death's Door are not
 * "defeated": they stay in the order and roll on their turn). Passing the last one starts
 * a new round.
 */
export function nextTurn(
  order: { id: string; defeated: boolean }[],
  current: string | null,
  round: number,
): { turn: string | null; round: number } {
  const alive = order.filter((e) => !e.defeated);
  if (alive.length === 0) return { turn: null, round };
  const i = current === null ? -1 : order.findIndex((e) => e.id === current);
  if (current === null || i < 0) return { turn: alive[0]!.id, round: Math.max(1, round) };
  for (let j = i + 1; j < order.length; j++) {
    if (!order[j]!.defeated) return { turn: order[j]!.id, round };
  }
  return { turn: alive[0]!.id, round: round + 1 };
}

/**
 * Someone leaves the fight. If it was their turn, the turn passes to whoever comes next (a
 * new round when they were the last); nobody's effects count down, since that turn never
 * ended. Anyone else leaving changes nothing.
 */
export function turnAfterRemoving(
  order: { id: string; defeated: boolean }[],
  removed: string,
  current: string | null,
  round: number,
): { turn: string | null; round: number } {
  if (current !== removed) return { turn: current, round };
  const n = nextTurn(order, current, round);
  return n.turn === removed ? { turn: null, round } : n;
}

/** Back one turn (no effects are undone). */
export function previousTurn(
  order: { id: string; defeated: boolean }[],
  current: string | null,
  round: number,
): { turn: string | null; round: number } {
  const i = current === null ? -1 : order.findIndex((e) => e.id === current);
  if (i < 0) return { turn: current, round };
  for (let j = i - 1; j >= 0; j--) {
    if (!order[j]!.defeated) return { turn: order[j]!.id, round };
  }
  if (round <= 1) return { turn: current, round };
  const alive = order.filter((e) => !e.defeated);
  return { turn: alive[alive.length - 1]?.id ?? current, round: round - 1 };
}

/** Count down a list of round-based effects; the ones at their last round go away. */
export function tickRounds<T>(
  list: T[],
  get: (x: T) => number | null,
  set: (x: T, n: number) => T,
): { list: T[]; ended: T[]; changed: boolean } {
  const ended: T[] = [];
  const out: T[] = [];
  let changed = false;
  for (const x of list) {
    const n = get(x);
    if (n === null) out.push(x);
    else if (n <= 1) {
      ended.push(x);
      changed = true;
    } else {
      out.push(set(x, n - 1));
      changed = true;
    }
  }
  return { list: out, ended, changed };
}

/** End of a character's turn: buffs and conditions with a duration lose a round. */
export function endOfTurnPatches(sheet: Sheet): { patches: Patch[]; ended: string[] } {
  const patches: Patch[] = [];
  const buffs = tickRounds(
    sheet.ficha.buffs,
    (b) => (b.ativo ? b.duracao : null),
    (b, n) => ({ ...b, duracao: n }),
  );
  if (buffs.changed) patches.push({ path: ['ficha', 'buffs'], value: buffs.list });
  const status = tickRounds(
    sheet.ficha.status,
    (s) => (s.ativo ? s.rodadas : null),
    (s, n) => ({ ...s, rodadas: n }),
  );
  if (status.changed) patches.push({ path: ['ficha', 'status'], value: status.list });
  return {
    patches,
    ended: [...buffs.ended.map((b) => b.nome || b.alvo), ...status.ended.map((s) => s.nome)],
  };
}

/**
 * Start of combat: Luck Charges are topped up to SOR with temporary ones.
 * Returns the patch (if any) and the count before, to undo the extras at the end.
 */
export function startLuck(sheet: Sheet, d: Derived): { patch: Patch | null; before: number } {
  const before = sheet.ficha.vitais.cargasSorte ?? 0;
  const sor = Math.max(0, d.attr.SOR.total);
  return {
    before,
    patch: before < sor ? { path: ['ficha', 'vitais', 'cargasSorte'], value: sor } : null,
  };
}

/**
 * End of combat: temporary charges disappear. They're spent first, so the character keeps
 * at most what they had before the fight.
 */
export function endLuck(current: number, before: number | null | undefined): number {
  if (before === null || before === undefined) return current;
  return Math.max(0, Math.min(current, before));
}

/** Damage (positive) or healing (negative) to an enemy, never above its maximum. */
export function applyHp(hp: number | null, max: number | null, damage: number): number {
  const now = (hp ?? max ?? 0) - damage;
  return max !== null && max !== undefined ? Math.min(max, now) : now;
}

/** "Sombra" ×3 → "Sombra A", "Sombra B", "Sombra C". One → unchanged. */
export function enemyNames(name: string, count: number): string[] {
  const base = name.trim() || 'Inimigo';
  if (count <= 1) return [base];
  return Array.from({ length: count }, (_, i) => `${base} ${String.fromCharCode(65 + i)}`);
}

/** Death's Door markers left: the sheet's three circles (false = intact, true = already lost). */
export function markersLeft(marcadores: boolean[]): number {
  return 3 - marcadores.slice(0, 3).filter(Boolean).length;
}

/** Lose one marker: the first intact circle gets struck. */
export function loseMarker(marcadores: [boolean, boolean, boolean]): [boolean, boolean, boolean] {
  const out = [...marcadores] as [boolean, boolean, boolean];
  const i = out.indexOf(false);
  if (i >= 0) out[i] = true;
  return out;
}

/**
 * Click on marker `i` (progressive, left to right): an intact one strikes it and every marker
 * before it; a lost one restores it and every marker after it.
 */
export function toggleMarker(
  marcadores: readonly boolean[],
  i: number,
): [boolean, boolean, boolean] {
  const lost = Boolean(marcadores[i]);
  return [0, 1, 2].map((j) => (lost ? j < i : j <= i)) as [boolean, boolean, boolean];
}

/**
 * Damage after the target's Damage Reduction (RD), never below 0. Healing (negative) and
 * damage that ignores resistance pass through unchanged.
 */
export function reduceDamage(amount: number, rd: number, ignoreRd = false): number {
  if (amount <= 0 || ignoreRd) return amount;
  return Math.max(0, amount - Math.max(0, rd));
}
