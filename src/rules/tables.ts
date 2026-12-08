/**
 * Numeric tables from Grimório do Coração (Livro Base, Parte III–IV).
 * Only numbers and short names — no rule text.
 */

export interface LevelRow {
  level: number;
  /** Total (cumulative) EXP needed to reach this level. */
  exp: number;
  /** Social skill points gained on reaching this level. */
  social: number;
  /** Combat skill points gained on reaching this level. */
  combat: number;
  /** Whether this level grants a Feito (Talento). */
  feat: boolean;
}

const EXP_BY_LEVEL = [
  0, 300, 900, 1800, 3000, 4500, 6300, 8400, 10800, 13500, 16500, 19800, 23400, 27300, 31500, 36000,
  40800, 45900, 51300, 57000,
];

/** Levels 1–20. Odd levels: +2 social; even: +1 social and a Feito; multiples of 3: +1 combat. */
export const LEVELS: LevelRow[] = EXP_BY_LEVEL.map((exp, i) => {
  const level = i + 1;
  if (level === 1) return { level, exp, social: 0, combat: 0, feat: false };
  return {
    level,
    exp,
    social: level % 2 === 1 ? 2 : 1,
    combat: level % 3 === 0 ? 1 : 0,
    feat: level % 2 === 0,
  };
});

export const MAX_LEVEL = LEVELS.length;

/** Starting points at character creation. */
export const STARTING_COMBAT_POINTS = 18;
export const STARTING_SOCIAL_POINTS = 7;
export const STARTING_COMBAT_MIN = 1;
export const STARTING_COMBAT_MAX = 5;
export const STARTING_PR = 5;

export function levelForExp(exp: number | null | undefined): number {
  const e = typeof exp === 'number' && Number.isFinite(exp) ? exp : 0;
  let level = 1;
  for (const row of LEVELS) if (e >= row.exp) level = row.level;
  return level;
}

/** EXP needed for the next level, or null at the cap. */
export function nextLevelExp(level: number): number | null {
  return LEVELS[level]?.exp ?? null;
}

export function levelRow(level: number): LevelRow | undefined {
  return LEVELS[level - 1];
}

/** Everything gained from level 2 up to `level` (inclusive). */
export function gainsUpTo(level: number): { social: number; combat: number; feats: number } {
  let social = 0;
  let combat = 0;
  let feats = 0;
  for (const row of LEVELS) {
    if (row.level < 2 || row.level > level) continue;
    social += row.social;
    combat += row.combat;
    if (row.feat) feats++;
  }
  return { social, combat, feats };
}

/** Levels that grant a Feito, up to the cap. */
export const FEAT_LEVELS = LEVELS.filter((r) => r.feat).map((r) => r.level);

/** Title for each social skill at Grau 0–V. */
export const SOCIAL_TITLES: Record<string, readonly string[]> = {
  conhecimento: ['Preguiçoso', 'Ciente', 'Sabido', 'Estudado', 'Enciclopédico', 'Erudito'],
  disciplina: ['Desatento', 'Decente', 'Persistente', 'Minucioso', 'Magistral', 'Transcendente'],
  empatia: ['Indiferente', 'Inofensivo', 'Gentil', 'Generoso', 'Altruísta', 'Angelical'],
  charme: ['Sem Graça', 'Existente', 'Confiante', 'Suave', 'Popular', 'Debonair'],
  expressao: ['Monótono', 'Rudimentar', 'Eloquente', 'Inspirador', 'Tocante', 'Fascinante'],
  coragem: ['Tímido', 'Comum', 'Determinado', 'Firme', 'Destemido', 'Fodão'],
};

export function socialTitle(skill: string, tier: number): string {
  return SOCIAL_TITLES[skill]?.[Math.max(0, Math.min(5, tier))] ?? '';
}

/** Work pay in PR per block, by the Grau of the job's social skill (0–V). */
export const WORK_PAY_PER_BLOCK = [0.5, 0.5, 1, 2, 3, 5] as const;

/** Blocks per day: part-time 1, full-time 2; at most 5 working days a week. */
export const MAX_BLOCKS_PER_DAY = 2;
export const MAX_WORK_DAYS = 5;

/**
 * Academic welfare (for characters without a job): weekly PR by the sum of the
 * Conhecimento and Disciplina Graus.
 */
export function academicWelfare(knowledgeTier: number, disciplineTier: number): number {
  const sum = knowledgeTier + disciplineTier;
  if (sum >= 8) return 12.5;
  if (sum >= 6) return 7.5;
  if (sum >= 4) return 5;
  if (sum >= 2) return 2.5;
  return 1.25;
}

/** Social-tier perks that change numbers automatically (Livro Base, Habilidades Sociais). */
export const DISCIPLINE_I_HP = 10;
export const DISCIPLINE_I_ENERGY = 1;
export const DISCIPLINE_II_ARMOR_DR = 2;
