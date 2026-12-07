import { initiativeBonus, maxEnergy, maxHp, movement, socialTier } from '../../rules/formulas';
import {
  COMBAT_ATTRS,
  SOCIAL_SKILLS,
  type CombatAttr,
  type Sheet,
  type SocialSkill,
} from './schema';

const n = (v: number | null | undefined) => (typeof v === 'number' ? v : 0);
const MAX_TIER = 5;

export interface Derived {
  activePersonaIndex: number | null;
  /** Sum of active buffs per target key (only targets that have any). */
  buffTotals: Record<string, number>;
  attr: Record<CombatAttr, { base: number; buffs: number; persona: number; total: number }>;
  /**
   * Social skills: Persona bonuses add POINTS; buffs add GRAU (tier) directly, capped at V.
   * `total` = points + Persona; `baseTier` comes from `total`; `tier` = baseTier + buffs.
   */
  social: Record<
    SocialSkill,
    {
      points: number;
      persona: number;
      total: number;
      baseTier: number;
      buffs: number;
      tier: number;
    }
  >;
  pvMaxAuto: number;
  energiaMaxAuto: number;
  pvMax: number;
  iniciativa: number;
  movimento: number;
  inDeathsDoor: boolean;
}

/** Values computed from the sheet (attribute totals with the active Persona, PV, etc.). */
export function derive(sheet: Sheet): Derived {
  const idx = sheet.ficha.personaAtiva;
  const persona = idx !== null && idx >= 0 ? sheet.personas[idx] : undefined;

  const buffTotals: Record<string, number> = {};
  for (const b of sheet.ficha.buffs) {
    if (!b.ativo || typeof b.valor !== 'number') continue;
    buffTotals[b.alvo] = (buffTotals[b.alvo] ?? 0) + b.valor;
  }

  const attr = Object.fromEntries(
    COMBAT_ATTRS.map(({ key }) => {
      const base = n(sheet.ficha.combate[key].base);
      const buffs = buffTotals[key] ?? 0;
      const p = n(persona?.bonusCombate[key]);
      return [key, { base, buffs, persona: p, total: base + buffs + p }];
    }),
  ) as Derived['attr'];

  const social = Object.fromEntries(
    SOCIAL_SKILLS.map(({ key }) => {
      const points = n(sheet.ficha.social[key].pontos);
      const p = n(persona?.bonusSocial[key]);
      const total = points + p;
      const baseTier = socialTier(total);
      const buffs = buffTotals[key] ?? 0;
      const tier = Math.min(MAX_TIER, Math.max(0, baseTier + buffs));
      return [key, { points, persona: p, total, baseTier, buffs, tier }];
    }),
  ) as Derived['social'];

  const level = Math.max(1, n(sheet.ficha.identidade.nivel) || 1);
  const pvMaxAuto = maxHp(attr.VIT.total, level);
  const energiaMaxAuto = maxEnergy(attr.VIT.total, level);
  const pvMax = sheet.ficha.vitais.pvMax ?? pvMaxAuto;
  const pvAtual = sheet.ficha.vitais.pvAtual;

  return {
    activePersonaIndex: persona ? idx : null,
    buffTotals,
    attr,
    social,
    pvMaxAuto,
    energiaMaxAuto,
    pvMax,
    iniciativa: initiativeBonus(attr.AGI.total),
    movimento: movement(attr.AGI.total),
    inDeathsDoor: pvAtual !== null && pvAtual <= 0,
  };
}

export const TIER_LABELS = ['0', 'I', 'II', 'III', 'IV', 'V'] as const;

/** "1d12 + 2" / "1d12 − 1" / "1d12". */
export function withModifier(dice: string, mod: number): string {
  if (mod === 0) return dice;
  return `${dice} ${mod > 0 ? '+' : '−'} ${Math.abs(mod)}`;
}

/** Dice pools can't go below zero dice. */
export function pool(count: number, die = 'd6'): string {
  return `${Math.max(0, count)}${die}`;
}
