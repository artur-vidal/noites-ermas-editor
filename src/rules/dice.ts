/**
 * Dice notation and results. The rolls themselves happen in the database (`roll_dice`);
 * this module builds what to roll and reads what came back.
 */

/** Faces the server accepts. d1 is the book's "use the base value" (always 1); d2 is a coin. */
export const ALLOWED_SIDES = [1, 2, 4, 6, 8, 10, 12, 20, 100] as const;

/** Dice offered as buttons in the tray, like Google's roller (plus the book's d2 and d100). */
export const TRAY_SIDES = [4, 6, 8, 10, 12, 20, 100, 2] as const;

export const MAX_DICE = 200;

export type RollKind = 'livre' | 'acerto' | 'esquiva' | 'teste' | 'critico' | 'iniciativa' | 'dano';

export interface DiceTerm {
  n: number;
  sides: number;
  sign: 1 | -1;
  tag?: string;
}

export interface RolledTerm {
  sides: number;
  sign: 1 | -1;
  tag: string;
  values: number[];
}

export interface RollMeta {
  /** Target number for a test (shown as success/failure and by how much). */
  dificuldade?: number;
  /** Critical: the d10 confirms at this value or lower (2 + Margem de Crítico). */
  limite?: number;
  /** Death's Door: a result above this (the VIT) loses a marker. */
  perdeAcima?: number;
  /** The expression as typed, for free rolls. */
  expr?: string;
}

export interface RollRow {
  id: number;
  user_id: string | null;
  character_id: string | null;
  who: string;
  character_name: string;
  kind: RollKind;
  label: string;
  dice: RolledTerm[];
  modifier: number;
  luck: number;
  total: number;
  meta: RollMeta;
  secret: boolean;
  at: string;
}

export const KIND_LABEL: Record<RollKind, string> = {
  livre: 'Rolagem',
  acerto: 'Acerto',
  esquiva: 'Esquiva',
  teste: 'Teste',
  critico: 'Crítico',
  iniciativa: 'Iniciativa',
  dano: 'Dano',
};

export function rollTitle(r: Pick<RollRow, 'kind' | 'label'>): string {
  return r.label || KIND_LABEL[r.kind];
}

export function isAllowedSides(n: number): boolean {
  return (ALLOWED_SIDES as readonly number[]).includes(n);
}

/** 'd6' → 6. */
export function sidesOf(die: string): number {
  return Number(die.replace(/^d/i, ''));
}

export function diceCount(terms: DiceTerm[]): number {
  return terms.reduce((a, t) => a + t.n, 0);
}

/**
 * Parse "2d6 + TECd6 − 1d4 + 3". `vars` resolves names used as a dice count
 * (FORd10) or as a number (+ AGI). Case-insensitive. Accepts "−" and "d" without a count.
 */
export function parseExpression(
  input: string,
  vars: Record<string, number> = {},
): { terms: DiceTerm[]; modifier: number } {
  const src = input.replace(/[−–]/g, '-').replace(/\s+/g, '');
  if (!src) throw new Error('Expressão vazia');
  const upperVars = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k.toUpperCase(), v]));
  const tokens = src.match(/[+-]?[^+-]+/g);
  if (!tokens || tokens.join('') !== src) throw new Error(`"${input}" não é uma rolagem.`);

  const terms: DiceTerm[] = [];
  let modifier = 0;
  for (const token of tokens) {
    const sign: 1 | -1 = token.startsWith('-') ? -1 : 1;
    const body = token.replace(/^[+-]/, '');
    if (!body) throw new Error(`"${input}" não é uma rolagem.`);

    const dice = /^([a-z]+|\d*)d(\d+)$/i.exec(body);
    if (dice) {
      const countRaw = dice[1]!;
      const sides = Number(dice[2]);
      let n: number;
      if (countRaw === '') n = 1;
      else if (/^\d+$/.test(countRaw)) n = Number(countRaw);
      else {
        const v = upperVars[countRaw.toUpperCase()];
        if (v === undefined) throw new Error(`"${countRaw}" não é um atributo`);
        n = Math.max(0, v);
      }
      if (!isAllowedSides(sides)) throw new Error(`Não existe d${sides} aqui`);
      terms.push({ n, sides, sign });
      continue;
    }
    if (/^\d+$/.test(body)) {
      modifier += sign * Number(body);
      continue;
    }
    // "2SOR": a multiple of an attribute
    const times = /^(\d+)\*?([a-z]+)$/i.exec(body);
    if (times) {
      const tv = upperVars[times[2]!.toUpperCase()];
      if (tv === undefined) throw new Error(`"${times[2]}" não é um atributo`);
      modifier += sign * Number(times[1]) * tv;
      continue;
    }
    const v = upperVars[body.toUpperCase()];
    if (v === undefined) throw new Error(`"${body}" não é uma rolagem.`);
    modifier += sign * v;
  }
  if (diceCount(terms) > MAX_DICE) throw new Error(`No máximo ${MAX_DICE} dados por vez`);
  return { terms, modifier };
}

/** "3d6 + 1d4 − 2" from terms (groups equal dice). */
export function formatTerms(terms: DiceTerm[], modifier = 0): string {
  const parts: string[] = [];
  for (const t of terms) {
    if (t.n === 0) continue;
    const s = `${t.n}d${t.sides}`;
    parts.push(parts.length === 0 ? (t.sign < 0 ? `−${s}` : s) : `${t.sign < 0 ? '−' : '+'} ${s}`);
  }
  if (modifier !== 0) {
    const s = String(Math.abs(modifier));
    parts.push(
      parts.length === 0 ? (modifier < 0 ? `−${s}` : s) : `${modifier < 0 ? '−' : '+'} ${s}`,
    );
  }
  return parts.join(' ') || '0';
}

/** Merge a die into a tray: 2d6 + one more d6 → 3d6. Order of first use is kept. */
export function addToTray(tray: DiceTerm[], sides: number, delta = 1): DiceTerm[] {
  const i = tray.findIndex((t) => t.sides === sides && t.sign === 1);
  if (i < 0) return delta > 0 ? [...tray, { n: delta, sides, sign: 1 }] : tray;
  const n = tray[i]!.n + delta;
  return n <= 0 ? tray.filter((_, j) => j !== i) : tray.map((t, j) => (j === i ? { ...t, n } : t));
}

/** The risk die: roll it once adding, once subtracting (Parte IV). */
export function riskTerms(sides: 0 | 4 | 6): DiceTerm[] {
  if (!sides) return [];
  return [
    { n: 1, sides, sign: 1, tag: 'risco' },
    { n: 1, sides, sign: -1, tag: 'risco' },
  ];
}

/** Critical hits confirm on 1–2 of a d10; each Margem de Crítico +1 widens it by one. */
export function critLimit(margin: number): number {
  return Math.max(0, Math.min(10, 2 + margin));
}

export type Outcome =
  | { kind: 'crit'; ok: boolean }
  | { kind: 'test'; ok: boolean; by: number }
  | { kind: 'death'; ok: boolean }
  | null;

export function outcomeOf(row: Pick<RollRow, 'kind' | 'dice' | 'total' | 'meta'>): Outcome {
  if (row.kind === 'critico' && row.meta.limite !== undefined) {
    const v = row.dice[0]?.values[0];
    return { kind: 'crit', ok: v !== undefined && v <= row.meta.limite };
  }
  if (typeof row.meta.perdeAcima === 'number') {
    return { kind: 'death', ok: row.total <= row.meta.perdeAcima };
  }
  if (typeof row.meta.dificuldade === 'number') {
    const by = row.total - row.meta.dificuldade;
    return { kind: 'test', ok: by >= 0, by };
  }
  return null;
}

/** A random face, for the tumbling animation only (never a real result). */
export function fakeFace(sides: number): number {
  return Math.floor(Math.random() * sides) + 1;
}
