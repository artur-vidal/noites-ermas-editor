import { initiativeBonus, maxEnergy, maxHp, movement, socialTier } from '../../rules/formulas';
import {
  COMBAT_ATTRS,
  SOCIAL_SKILLS,
  type CombatAttr,
  type Sheet,
  type SocialSkill,
} from './schema';

const n = (v: number | null | undefined) => (typeof v === 'number' ? v : 0);

export interface Derived {
  activePersonaIndex: number | null;
  attr: Record<CombatAttr, { base: number; bonus: number; persona: number; total: number }>;
  social: Record<SocialSkill, { points: number; persona: number; total: number; tier: number }>;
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

  const attr = Object.fromEntries(
    COMBAT_ATTRS.map(({ key }) => {
      const base = n(sheet.ficha.combate[key].base);
      const bonus = n(sheet.ficha.combate[key].bonus);
      const p = n(persona?.bonusCombate[key]);
      return [key, { base, bonus, persona: p, total: base + bonus + p }];
    }),
  ) as Derived['attr'];

  const social = Object.fromEntries(
    SOCIAL_SKILLS.map(({ key }) => {
      const points = n(sheet.ficha.social[key].pontos);
      const p = n(persona?.bonusSocial[key]);
      const total = points + p;
      return [key, { points, persona: p, total, tier: socialTier(total) }];
    }),
  ) as Derived['social'];

  const level = Math.max(1, n(sheet.ficha.identidade.nivel) || 1);
  const pvMaxAuto = maxHp(attr.VIT.total, level);
  const energiaMaxAuto = maxEnergy(attr.VIT.total, level);
  const pvMax = sheet.ficha.vitais.pvMax ?? pvMaxAuto;
  const pvAtual = sheet.ficha.vitais.pvAtual;

  return {
    activePersonaIndex: persona ? idx : null,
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
