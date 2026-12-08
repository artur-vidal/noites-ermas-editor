import { initiativeBonus, maxEnergy, maxHp, movement, socialTier } from '../../rules/formulas';
import { BOOK_STATUSES, shiftDie, type StatusDef } from '../../rules/statuses';
import {
  academicWelfare,
  DISCIPLINE_I_ENERGY,
  DISCIPLINE_I_HP,
  DISCIPLINE_II_ARMOR_DR,
  gainsUpTo,
  levelForExp,
  levelRow,
  MAX_BLOCKS_PER_DAY,
  MAX_WORK_DAYS,
  nextLevelExp,
  socialTitle,
  STARTING_COMBAT_MAX,
  STARTING_COMBAT_MIN,
  STARTING_COMBAT_POINTS,
  STARTING_SOCIAL_POINTS,
  WORK_PAY_PER_BLOCK,
} from '../../rules/tables';
import {
  COMBAT_ATTRS,
  SOCIAL_SKILLS,
  type CombatAttr,
  type Sheet,
  type SocialSkill,
} from './schema';

const n = (v: number | null | undefined) => (typeof v === 'number' ? v : 0);
const MAX_TIER = 5;

/** One contribution to a value, so the UI can explain where a number comes from. */
export interface Part {
  source: string;
  value: number;
}

export interface DicePool {
  count: number;
  die: string;
  /** Can't roll at all (e.g. Choque prevents dodging). */
  blocked: boolean;
}

export interface Derived {
  activePersonaIndex: number | null;
  /** Sum of active buffs per target key (only targets that have any). */
  buffTotals: Record<string, number>;
  /** Active statuses with their definitions (unknown keys are skipped). */
  statuses: { id: string; def: StatusDef }[];

  level: number;
  levelFromExp: number;
  levelIsManual: boolean;
  nextLevelExp: number | null;
  /** Points the character should have spent by now vs. what's on the sheet. */
  points: {
    combatExpected: number;
    combatSpent: number;
    socialExpected: number;
    socialSpent: number;
    feats: number;
  };
  /** Warnings that never block editing. */
  warnings: string[];

  attr: Record<
    CombatAttr,
    { base: number; buffs: number; persona: number; other: number; total: number; parts: Part[] }
  >;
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
      title: string;
    }
  >;

  pvMaxAuto: number;
  pvMaxParts: Part[];
  energiaMaxAuto: number;
  energiaMaxParts: Part[];
  pvMax: number;
  energiaMax: number;
  reducaoDano: number;
  reducaoDanoParts: Part[];
  /** Penalty from being below zero Energy (−1 VIT/AGI per 2 points). */
  energyPenalty: number;
  passedOut: boolean;

  acerto: DicePool;
  esquiva: DicePool;
  iniciativa: number;
  movimento: number;
  /** Damage per turn from statuses like Veneno. */
  danoPorTurno: number;
  inDeathsDoor: boolean;

  work: {
    skill: SocialSkill | null;
    rateAuto: number | null;
    rate: number | null;
    blocks: number;
    weekly: number | null;
    welfare: number | null;
    warnings: string[];
  };
}

/** Values computed from the sheet: totals with buffs, Persona, statuses, level and income. */
export function derive(sheet: Sheet, statusDefs: StatusDef[] = BOOK_STATUSES): Derived {
  const f = sheet.ficha;
  const idx = f.personaAtiva;
  const persona = idx !== null && idx >= 0 ? sheet.personas[idx] : undefined;

  // ----- buffs -----
  const buffTotals: Record<string, number> = {};
  for (const b of f.buffs) {
    if (!b.ativo || typeof b.valor !== 'number') continue;
    buffTotals[b.alvo] = (buffTotals[b.alvo] ?? 0) + b.valor;
  }
  const buff = (key: string) => buffTotals[key] ?? 0;

  // ----- statuses -----
  const defs = new Map(statusDefs.map((d) => [d.key, d]));
  const statuses = f.status
    .filter((s) => s.ativo)
    .map((s) => ({ id: s.id, def: defs.get(s.key) }))
    .filter((s): s is { id: string; def: StatusDef } => Boolean(s.def));

  // ----- level -----
  const levelFromExp = levelForExp(sheet.informacoes.progresso.exp);
  const levelIsManual = typeof f.identidade.nivel === 'number';
  const level = Math.max(1, levelIsManual ? (f.identidade.nivel as number) : levelFromExp);

  // ----- Energy below zero: −1 VIT and −1 AGI for every 2 points under 0 -----
  const energiaAtual = f.vitais.energiaAtual;
  const energyPenalty =
    typeof energiaAtual === 'number' && energiaAtual < 0 ? Math.floor(-energiaAtual / 2) : 0;

  // ----- combat attributes -----
  const attr = Object.fromEntries(
    COMBAT_ATTRS.map(({ key }) => {
      const base = n(f.combate[key].base);
      const buffs = buff(key);
      const p = n(persona?.bonusCombate[key]);
      const parts: Part[] = [];
      if (buffs) parts.push({ source: 'Buffs', value: buffs });
      if (p) parts.push({ source: 'Persona', value: p });
      for (const s of statuses) {
        const v = s.def.efeitos.attr?.[key];
        if (v) parts.push({ source: s.def.nome, value: v });
      }
      if (energyPenalty && (key === 'VIT' || key === 'AGI')) {
        parts.push({ source: 'Energia negativa', value: -energyPenalty });
      }
      const other = parts
        .filter((x) => x.source !== 'Buffs' && x.source !== 'Persona')
        .reduce((a, x) => a + x.value, 0);
      return [key, { base, buffs, persona: p, other, total: base + buffs + p + other, parts }];
    }),
  ) as Derived['attr'];

  // ----- social skills -----
  const social = Object.fromEntries(
    SOCIAL_SKILLS.map(({ key }) => {
      const points = n(f.social[key].pontos);
      const p = n(persona?.bonusSocial[key]);
      const total = points + p;
      const baseTier = socialTier(total);
      const buffs = buff(key);
      const tier = Math.min(MAX_TIER, Math.max(0, baseTier + buffs));
      return [
        key,
        { points, persona: p, total, baseTier, buffs, tier, title: socialTitle(key, tier) },
      ];
    }),
  ) as Derived['social'];

  // ----- PV / Energia / Redução de dano -----
  const discTier = social.disciplina.tier;
  const pvMaxParts: Part[] = [
    {
      source: `Fórmula (VIT ${attr.VIT.total}, Nv. ${level})`,
      value: maxHp(attr.VIT.total, level),
    },
  ];
  if (discTier >= 1) pvMaxParts.push({ source: 'Disciplina I', value: DISCIPLINE_I_HP });
  if (buff('pvMax')) pvMaxParts.push({ source: 'Buffs', value: buff('pvMax') });
  const pvMaxAuto = pvMaxParts.reduce((a, x) => a + x.value, 0);

  const energiaMaxParts: Part[] = [
    {
      source: `Fórmula (VIT ${attr.VIT.total}, Nv. ${level})`,
      value: maxEnergy(attr.VIT.total, level),
    },
  ];
  if (discTier >= 1) energiaMaxParts.push({ source: 'Disciplina I', value: DISCIPLINE_I_ENERGY });
  if (buff('energiaMax')) energiaMaxParts.push({ source: 'Buffs', value: buff('energiaMax') });
  const energiaMaxAuto = energiaMaxParts.reduce((a, x) => a + x.value, 0);

  const pvMax = f.vitais.pvMax ?? pvMaxAuto;
  const energiaMax = f.vitais.energiaMax ?? energiaMaxAuto;

  const reducaoDanoParts: Part[] = [];
  if (f.vitais.reducaoDano) reducaoDanoParts.push({ source: 'Ficha', value: f.vitais.reducaoDano });
  const wearingArmor = f.equipamento.armadura.nome.trim() !== '';
  if (discTier >= 2 && wearingArmor) {
    reducaoDanoParts.push({ source: 'Disciplina II (armadura)', value: DISCIPLINE_II_ARMOR_DR });
  }
  if (buff('reducaoDano')) reducaoDanoParts.push({ source: 'Buffs', value: buff('reducaoDano') });
  const reducaoDano = reducaoDanoParts.reduce((a, x) => a + x.value, 0);

  // ----- dice, initiative, movement (statuses can change them) -----
  const acerto: DicePool = { count: attr.TEC.total, die: 'd6', blocked: false };
  const esquiva: DicePool = { count: attr.AGI.total, die: 'd6', blocked: false };
  let movMult = 1;
  let danoPct = 0;
  for (const { def } of statuses) {
    const e = def.efeitos;
    acerto.count += e.acertoQtd ?? 0;
    esquiva.count += e.esquivaQtd ?? 0;
    if (e.acertoDado) acerto.die = shiftDie(acerto.die, e.acertoDado);
    if (e.esquivaDado) esquiva.die = shiftDie(esquiva.die, e.esquivaDado);
    if (e.semEsquiva) esquiva.blocked = true;
    if (e.movimentoMult !== undefined) movMult *= e.movimentoMult;
    danoPct += e.danoPorTurnoPct ?? 0;
  }
  acerto.count = Math.max(0, acerto.count);
  esquiva.count = Math.max(0, esquiva.count);

  const movimento = Math.max(
    0,
    Math.floor((movement(attr.AGI.total) + buff('movimento')) * movMult),
  );
  const pvAtual = f.vitais.pvAtual;

  // ----- points to distribute -----
  const gains = gainsUpTo(level);
  const combatSpent = COMBAT_ATTRS.reduce((a, { key }) => a + n(f.combate[key].base), 0);
  const socialSpent = SOCIAL_SKILLS.reduce((a, { key }) => a + n(f.social[key].pontos), 0);
  const points = {
    combatExpected: STARTING_COMBAT_POINTS + gains.combat,
    combatSpent,
    socialExpected: STARTING_SOCIAL_POINTS + gains.social,
    socialSpent,
    feats: gains.feats,
  };

  const warnings: string[] = [];
  if (level === 1) {
    for (const { key, label } of COMBAT_ATTRS) {
      const v = f.combate[key].base;
      if (typeof v === 'number' && (v < STARTING_COMBAT_MIN || v > STARTING_COMBAT_MAX)) {
        warnings.push(`${label} ${v}: na criação cada Habilidade de Combate fica entre 1 e 5.`);
      }
    }
  }
  if (combatSpent !== points.combatExpected && combatSpent > 0) {
    const diff = points.combatExpected - combatSpent;
    warnings.push(
      diff > 0
        ? `Faltam distribuir ${diff} ponto(s) de combate (${combatSpent}/${points.combatExpected}).`
        : `${-diff} ponto(s) de combate a mais que o esperado (${combatSpent}/${points.combatExpected}).`,
    );
  }
  if (socialSpent !== points.socialExpected && socialSpent > 0) {
    const diff = points.socialExpected - socialSpent;
    warnings.push(
      diff > 0
        ? `Faltam distribuir ${diff} ponto(s) sociais (${socialSpent}/${points.socialExpected}).`
        : `${-diff} ponto(s) sociais a mais que o esperado (${socialSpent}/${points.socialExpected}).`,
    );
  }

  // ----- work income -----
  const prog = sheet.informacoes.progresso;
  const skill = (SOCIAL_SKILLS.find((s) => s.key === prog.pericia)?.key ??
    null) as SocialSkill | null;
  const rateAuto = skill ? WORK_PAY_PER_BLOCK[social[skill].tier]! : null;
  const rate = prog.prPorBloco ?? rateAuto;
  const dayBlocks = Object.values(prog.blocos).map((b) => n(b));
  const blocks = dayBlocks.reduce((a, b) => a + b, 0);
  const workWarnings: string[] = [];
  if (dayBlocks.some((b) => b > MAX_BLOCKS_PER_DAY)) {
    workWarnings.push(`No máximo ${MAX_BLOCKS_PER_DAY} blocos por dia.`);
  }
  if (dayBlocks.filter((b) => b > 0).length > MAX_WORK_DAYS) {
    workWarnings.push(`No máximo ${MAX_WORK_DAYS} dias de trabalho por semana.`);
  }
  const hasJob = prog.trabalho.trim() !== '';

  return {
    activePersonaIndex: persona ? idx : null,
    buffTotals,
    statuses,
    level,
    levelFromExp,
    levelIsManual,
    nextLevelExp: nextLevelExp(level),
    points,
    warnings,
    attr,
    social,
    pvMaxAuto,
    pvMaxParts,
    energiaMaxAuto,
    energiaMaxParts,
    pvMax,
    energiaMax,
    reducaoDano,
    reducaoDanoParts,
    energyPenalty,
    passedOut: energyPenalty > 0 && attr.VIT.total <= 0,
    acerto,
    esquiva,
    iniciativa: initiativeBonus(attr.AGI.total) + buff('iniciativa'),
    movimento,
    danoPorTurno: Math.ceil((pvMax * danoPct) / 100),
    inDeathsDoor: pvAtual !== null && pvAtual <= 0,
    work: {
      skill,
      rateAuto,
      rate,
      blocks,
      weekly: rate !== null ? blocks * rate : null,
      welfare: hasJob ? null : academicWelfare(social.conhecimento.tier, social.disciplina.tier),
      warnings: workWarnings,
    },
  };
}

/** What a level grants, for the level-up notice. */
export function levelGains(level: number) {
  const row = levelRow(level);
  return row ? { social: row.social, combat: row.combat, feat: row.feat } : null;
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

export function formatPool(p: DicePool): string {
  return p.blocked ? '—' : pool(p.count, p.die);
}

/** "Fórmula: +33 · Disciplina I: +10" for tooltips. */
export function explain(parts: Part[]): string {
  return parts.map((p) => `${p.source}: ${p.value > 0 ? '+' : ''}${p.value}`).join(' · ');
}
