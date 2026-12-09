/**
 * Equipment rules (Parte VIII): what a weapon, armor or accessory's text means in numbers.
 * Only well-known patterns are applied; anything else stays as text for the table to rule on.
 */
import type { CombatAttr, SocialSkill } from '../features/sheet/schema';
import { parseExpression, type DiceTerm } from './dice';

const ATTRS: CombatAttr[] = ['FOR', 'MAG', 'TEC', 'AGI', 'VIT', 'SOR'];
const SOCIAL: Record<string, SocialSkill> = {
  conhecimento: 'conhecimento',
  disciplina: 'disciplina',
  empatia: 'empatia',
  charme: 'charme',
  expressao: 'expressao',
  coragem: 'coragem',
};

export interface EquipBonus {
  attr: Partial<Record<CombatAttr, number>>;
  /** Social skill POINTS (like a Persona's bonus), e.g. "+2 Pts. Charme". */
  social: Partial<Record<SocialSkill, number>>;
  pv: number;
  energia: number;
  movimento: number;
  rd: number;
  /** "Requer 3 FOR para ser utilizada". */
  requerFor: number | null;
}

export function emptyBonus(): EquipBonus {
  return { attr: {}, social: {}, pv: 0, energia: 0, movimento: 0, rd: 0, requerFor: null };
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Bonuses written in an equipment's text. Clauses about a target ("Alvo recebe −2 FOR…") or
 * conditional ones ("para", "quando", "se") are left alone.
 */
export function parseBonuses(text: string): EquipBonus {
  const out = emptyBonus();
  if (!text) return out;
  // Drop the dots of abbreviations so they don't split clauses ("+2 Lim. Energia").
  const clean = text.replace(/[−–]/g, '-').replace(/(Lim|Pts?|Pg|Hab)\./gi, '$1');
  const req = /requer\s+(\d+)\s+FOR/i.exec(clean);
  if (req) out.requerFor = Number(req[1]);

  for (const clause of clean.split(/[;.]|,(?![^(]*\))/)) {
    const c = fold(clause);
    if (/\b(alvo|inimigo|aliado|quando|caso|se voce|durante|contra|testes? de)\b/.test(c)) continue;

    for (const m of clause.matchAll(/([+-])\s?(\d+)\s*(FOR|MAG|TEC|AGI|VIT|SOR)\b(?!\s*d)/g)) {
      const k = m[3] as CombatAttr;
      out.attr[k] = (out.attr[k] ?? 0) + Number(m[1]! + m[2]!);
    }
    for (const m of fold(clause).matchAll(
      /([+-])\s?(\d+)\s*(?:pts?\.?\s*(?:de\s*)?)?(conhecimento|disciplina|empatia|charme|expressao|coragem)\b/g,
    )) {
      const k = SOCIAL[m[3]!]!;
      out.social[k] = (out.social[k] ?? 0) + Number(m[1]! + m[2]!);
    }
    const pv = /([+-])\s?(\d+)\s*PV\b/.exec(clause);
    if (pv) out.pv += Number(pv[1]! + pv[2]!);
    const en = /([+-])\s?(\d+)\s*(?:Lim\.?\s*(?:de\s*)?)?Energia\b/i.exec(clause);
    if (en) out.energia += Number(en[1]! + en[2]!);
    const mov = /Mover\s*\+?\s*(\d+)\b/i.exec(clause) ?? /\+\s?(\d+)\s*Movimento\b/i.exec(clause);
    if (mov) out.movimento += Number(mov[1]);
    const rd = /([+-])\s?(\d+)\s*Redu[cç][aã]o de Dano\b/i.exec(clause);
    if (rd) out.rd += Number(rd[1]! + rd[2]!);
  }
  return out;
}

export function addBonus(a: EquipBonus, b: EquipBonus): EquipBonus {
  const sum = <K extends string>(x: Partial<Record<K, number>>, y: Partial<Record<K, number>>) => {
    const r = { ...x };
    for (const [k, v] of Object.entries(y) as [K, number][]) r[k] = (r[k] ?? 0) + v;
    return r;
  };
  return {
    attr: sum(a.attr, b.attr),
    social: sum(a.social, b.social),
    pv: a.pv + b.pv,
    energia: a.energia + b.energia,
    movimento: a.movimento + b.movimento,
    rd: a.rd + b.rd,
    requerFor: Math.max(a.requerFor ?? 0, b.requerFor ?? 0) || null,
  };
}

/** Attribute values for formulas, plus HAB (the better of FOR and MAG). */
export function formulaVars(attrs: Record<CombatAttr, number>): Record<string, number> {
  return { ...attrs, HAB: Math.max(attrs.FOR, attrs.MAG) };
}

/**
 * Armor damage reduction: "5", "VIT + 2", "2VIT", "3VIT". Null when it isn't a formula.
 */
export function armorReduction(text: string, attrs: Record<CombatAttr, number>): number | null {
  const src = text.trim();
  if (!src) return null;
  try {
    const { terms, modifier } = parseExpression(src, formulaVars(attrs));
    return terms.length ? null : modifier;
  } catch {
    return null;
  }
}

/** Weapon damage formula → dice to roll ("FORd6 + 2SOR" with FOR 3, SOR 2 → 3d6 + 4). */
export function weaponDamage(
  text: string,
  attrs: Record<CombatAttr, number>,
): { terms: DiceTerm[]; modifier: number } | null {
  if (!text.trim()) return null;
  try {
    const r = parseExpression(text, formulaVars(attrs));
    return r.terms.length ? r : null;
  } catch {
    return null;
  }
}

export { ATTRS as EQUIP_ATTRS };
