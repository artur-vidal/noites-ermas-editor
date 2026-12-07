/**
 * Core derived values from Grimório do Coração (Parte III).
 * All divisions round down unless stated otherwise.
 */

/** PV máx. = 25 + ((5 + VIT) × CNv) */
export function maxHp(vit: number, characterLevel: number): number {
  return 25 + (5 + vit) * characterLevel;
}

/** Energia máx. = VIT + (CNv / 2) */
export function maxEnergy(vit: number, characterLevel: number): number {
  return vit + Math.floor(characterLevel / 2);
}

/** Iniciativa bonus = AGI (roll is 1d12 + AGI). */
export function initiativeBonus(agi: number): number {
  return agi;
}

/** Movimento = AGI + 3 spaces per turn. */
export function movement(agi: number): number {
  return agi + 3;
}

/** Marcadores de Portas da Morte: a character entering Death's Door gets this many counters. */
export const DEATHS_DOOR_MARKERS = 3;

/** Minimum points for each social skill Tier (index = Tier 0–5). */
export const SOCIAL_TIER_THRESHOLDS = [0, 5, 15, 30, 55, 80] as const;

/** Social skill points → Tier (0–5). */
export function socialTier(points: number): number {
  let tier = 0;
  SOCIAL_TIER_THRESHOLDS.forEach((min, i) => {
    if (points >= min) tier = i;
  });
  return tier;
}
