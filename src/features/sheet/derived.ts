import { initiativeBonus, maxEnergy, maxHp, movement, socialTier } from '../../rules/formulas';
import { classDef, plumaSlots, type ClassDef } from '../../rules/classes';
import { BOOK_STATUSES, shiftDie, type StatusDef } from '../../rules/statuses';
import { armorReduction, parseBonuses, weaponDamage, type EquipBonus } from '../../rules/equipment';
import type { DiceTerm } from '../../rules/dice';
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

  /**
   * Combat attributes. `buffs` is everything shown in the sheet's "bônus" box: active buffs,
   * fixed increases, equipment effects and class abilities. `other` is conditions and the
   * negative-Energy penalty; `persona` the active Persona's bonus.
   */
  attr: Record<
    CombatAttr,
    { base: number; buffs: number; persona: number; other: number; total: number; parts: Part[] }
  >;
  /**
   * Social skills: Persona bonuses add POINTS; buffs add GRAU (tier) directly, capped at V.
   * `points` = base + extra (earned in play, outside the level-up distribution);
   * `total` = points + Persona; `baseTier` comes from `total`; `tier` = baseTier + buffs.
   */
  social: Record<
    SocialSkill,
    {
      points: number;
      base: number;
      extra: number;
      bonus: number;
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
  /** The equipped weapon's damage roll (from its formula), or null if it isn't one. */
  danoArma: { terms: DiceTerm[]; modifier: number } | null;
  /** Equipment that applies numbers: where each bonus comes from. */
  equipamento: { fonte: string; bonus: EquipBonus }[];
  /** Armor too heavy (FOR below its requirement): no damage reduction, movement 1. */
  armaduraPesada: boolean;
  iniciativa: number;
  movimento: number;
  /** Damage per turn from statuses like Veneno. */
  danoPorTurno: number;
  inDeathsDoor: boolean;

  classe: {
    def: ClassDef | null;
    maxPersonas: number | null;
    maxTypes: number;
    maxSpells: number;
    /** Supressor/Inocente: how many social→combat trades are allowed by now. */
    trocasPermitidas: number | null;
    /** Sombra: PM de Sombra earned so far (3 + social gains). */
    sombraPmGanho: number;
    /** Marebito: sum of Banquete levels vs. limit, and whether Gula is active. */
    banqueteTotal: number;
    gula: boolean;
    plumaSlots: number;
    /** Usuário Artificial: number of active Berserk bonuses. */
    berserkAtivos: number;
  };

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

export interface DeriveOptions {
  /**
   * An NPC sheet: the GM sets each social Grau directly (`social.<skill>.grau`), and there
   * are no level-up points to distribute, so no warnings about them.
   */
  npc?: boolean;
}

/** Values computed from the sheet: totals with buffs, Persona, statuses, level and income. */
export function derive(
  sheet: Sheet,
  statusDefs: StatusDef[] = BOOK_STATUSES,
  opts: DeriveOptions = {},
): Derived {
  const npc = opts.npc === true;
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
  // Fixed increases: plain, permanent additions, counted with the buffs.
  const increases: Record<string, Part[]> = {};
  for (const a of f.aumentos ?? []) {
    if (typeof a.valor !== 'number' || !a.valor) continue;
    (increases[a.alvo] ??= []).push({ source: a.origem.trim() || 'Aumento fixo', value: a.valor });
  }
  const increase = (key: string) => (increases[key] ?? []).reduce((s, x) => s + x.value, 0);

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

  // ----- class -----
  const cdef = classDef(f.identidade.classe);
  const cs = f.classe;
  const key = cdef?.key ?? '';
  const gainsNow = gainsUpTo(level);
  const trocas = key === 'supressor' || key === 'inocente' ? n(cs.trocas) : 0;
  const classAttr: Record<string, Part[]> = {};
  const addAttr = (attr: string, source: string, value: number) => {
    if (!value) return;
    (classAttr[attr] ??= []).push({ source, value });
  };
  const classSocialPoints: Record<string, number> = {};
  const classSocialTier: Record<string, number> = {};
  const has = (sec: string) => cdef?.sections.includes(sec as never) ?? false;

  if (has('pluma')) {
    for (const e of cs.pluma) {
      if (e.key === 'combate' && e.alvo) addAttr(e.alvo, 'Pluma', 1);
      if (e.key === 'social' && e.alvo)
        classSocialPoints[e.alvo] = (classSocialPoints[e.alvo] ?? 0) + 4;
    }
  }
  const berserkAtivos = has('berserk') ? cs.berserk.length : 0;
  if (has('berserk')) {
    for (const e of cs.berserk) {
      if (e.key === 'combate')
        for (const a of e.alvo.split(',').filter(Boolean)) addAttr(a, 'Berserk', 1);
      if (e.key === 'social' && e.alvo)
        classSocialTier[e.alvo] = (classSocialTier[e.alvo] ?? 0) + 1;
    }
  }
  let banqueteTotal = 0;
  if (has('banquete')) {
    for (const b of cs.banquete) {
      banqueteTotal += n(b.nivel);
      for (const { key: a } of COMBAT_ATTRS) addAttr(a, 'Banquete das Sombras', n(b.bonus[a]));
    }
  }
  const gula = has('banquete') && banqueteTotal > level;

  // ----- equipment: bonuses written in the weapon, armor and accessory -----
  const eq = f.equipamento;
  const equipamento = [
    { fonte: `Arma: ${eq.arma.nome || 'arma'}`, nome: eq.arma.nome, texto: eq.arma.efeito },
    {
      fonte: `Armadura: ${eq.armadura.nome || 'armadura'}`,
      nome: eq.armadura.nome,
      texto: eq.armadura.efeito,
    },
    {
      fonte: `Acessório: ${eq.acessorio.nome || 'acessório'}`,
      nome: eq.acessorio.nome,
      texto: eq.acessorio.efeito,
    },
  ]
    .filter((x) => x.nome.trim() || x.texto.trim())
    .map((x) => ({ fonte: x.fonte, bonus: parseBonuses(x.texto) }));
  const equipSocial: Record<string, number> = {};
  for (const { fonte, bonus } of equipamento) {
    for (const [a, v] of Object.entries(bonus.attr)) addAttr(a, fonte, v);
    for (const [k, v] of Object.entries(bonus.social)) equipSocial[k] = (equipSocial[k] ?? 0) + v;
  }

  // ----- Energy below zero: −1 VIT and −1 AGI for every 2 points under 0 -----
  const energiaAtual = f.vitais.energiaAtual;
  const energyPenalty =
    typeof energiaAtual === 'number' && energiaAtual < 0 ? Math.floor(-energiaAtual / 2) : 0;

  // ----- combat attributes -----
  const attr = Object.fromEntries(
    COMBAT_ATTRS.map(({ key }) => {
      const base = n(f.combate[key].base);
      // Equipment effects and class abilities count in the bônus box, like the buffs.
      const gear = (classAttr[key] ?? []).reduce((a, x) => a + x.value, 0);
      const buffs = buff(key) + increase(key) + gear;
      const p = n(persona?.bonusCombate[key]);
      const parts: Part[] = [];
      if (buff(key)) parts.push({ source: 'Buffs', value: buff(key) });
      parts.push(...(increases[key] ?? []));
      parts.push(...(classAttr[key] ?? []));
      if (p) parts.push({ source: 'Persona', value: p });
      const otherParts: Part[] = [];
      for (const s of statuses) {
        const v = s.def.efeitos.attr?.[key];
        if (v) otherParts.push({ source: s.def.nome, value: v });
      }
      if (energyPenalty && (key === 'VIT' || key === 'AGI')) {
        otherParts.push({ source: 'Energia negativa', value: -energyPenalty });
      }
      parts.push(...otherParts);
      const other = otherParts.reduce((a, x) => a + x.value, 0);
      return [key, { base, buffs, persona: p, other, total: base + buffs + p + other, parts }];
    }),
  ) as Derived['attr'];

  // ----- social skills -----
  const social = Object.fromEntries(
    SOCIAL_SKILLS.map(({ key }) => {
      const base = n(f.social[key].pontos);
      // Earned in play (activities, PM conversion) plus fixed increases.
      const extra = n(f.social[key].adicionais) + increase(key);
      const points = base + extra;
      const p =
        n(persona?.bonusSocial[key]) + (classSocialPoints[key] ?? 0) + (equipSocial[key] ?? 0);
      const total = points + p;
      /** Everything on top of the base points (shown in the "bônus" box). */
      const bonus = total - base;
      // NPC sheets: the Grau set by the GM (until set, the one the points give).
      const grau = f.social[key].grau;
      const baseTier =
        npc && typeof grau === 'number'
          ? Math.min(MAX_TIER, Math.max(0, Math.trunc(grau)))
          : socialTier(total);
      const buffs = buff(key) + (classSocialTier[key] ?? 0);
      const tier = Math.min(MAX_TIER, Math.max(0, baseTier + buffs));
      return [
        key,
        {
          points,
          base,
          extra,
          bonus,
          persona: p,
          total,
          baseTier,
          buffs,
          tier,
          title: socialTitle(key, tier),
        },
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
  if (has('pluma') && cs.pluma.some((e) => e.key === 'pv'))
    pvMaxParts.push({ source: 'Pluma', value: 10 });
  if (berserkAtivos) {
    const before = pvMaxParts.reduce((a, x) => a + x.value, 0);
    const cut = Math.ceil(before * 0.1 * berserkAtivos);
    pvMaxParts.push({ source: `Berserk (−${berserkAtivos * 10}%)`, value: -cut });
  }
  for (const { fonte, bonus } of equipamento) {
    if (bonus.pv) pvMaxParts.push({ source: fonte, value: bonus.pv });
  }
  const pvMaxAuto = pvMaxParts.reduce((a, x) => a + x.value, 0);

  const energiaMaxParts: Part[] = [
    {
      source: `Fórmula (VIT ${attr.VIT.total}, Nv. ${level})`,
      value: maxEnergy(attr.VIT.total, level),
    },
  ];
  if (discTier >= 1) energiaMaxParts.push({ source: 'Disciplina I', value: DISCIPLINE_I_ENERGY });
  if (buff('energiaMax')) energiaMaxParts.push({ source: 'Buffs', value: buff('energiaMax') });
  if (has('pluma') && cs.pluma.some((e) => e.key === 'energia')) {
    energiaMaxParts.push({ source: 'Pluma', value: 2 });
  }
  if (key === 'mirage' && gainsNow.combat + trocas > 0) {
    energiaMaxParts.push({ source: 'Encore', value: gainsNow.combat + trocas });
  }
  for (const { fonte, bonus } of equipamento) {
    if (bonus.energia) energiaMaxParts.push({ source: fonte, value: bonus.energia });
  }
  if (gula) {
    const before = energiaMaxParts.reduce((a, x) => a + x.value, 0);
    energiaMaxParts.push({ source: 'Gula Cognitiva (metade)', value: -Math.ceil(before / 2) });
  }
  const energiaMaxAuto = energiaMaxParts.reduce((a, x) => a + x.value, 0);

  const pvMax = f.vitais.pvMax ?? pvMaxAuto;
  const energiaMax = f.vitais.energiaMax ?? energiaMaxAuto;

  const reducaoDanoParts: Part[] = [];
  if (f.vitais.reducaoDano) reducaoDanoParts.push({ source: 'Ficha', value: f.vitais.reducaoDano });
  const wearingArmor = f.equipamento.armadura.nome.trim() !== '';
  if (discTier >= 2 && wearingArmor) {
    reducaoDanoParts.push({ source: 'Disciplina II (armadura)', value: DISCIPLINE_II_ARMOR_DR });
  }
  // Armor: its Red. de dano formula ("5", "VIT + 2", "2VIT"), unless it's too heavy to wear.
  const attrTotals = Object.fromEntries(
    COMBAT_ATTRS.map(({ key: k }) => [k, attr[k].total]),
  ) as Record<CombatAttr, number>;
  const armorBonus = equipamento.find((x) => x.fonte.startsWith('Armadura'))?.bonus;
  const armaduraPesada = wearingArmor && (armorBonus?.requerFor ?? 0) > attrTotals.FOR;
  const armorRd = armorReduction(f.equipamento.armadura.reducao, attrTotals);
  if (armorRd && !armaduraPesada) {
    reducaoDanoParts.push({
      source: `Armadura: ${f.equipamento.armadura.nome || 'armadura'}`,
      value: armorRd,
    });
  }
  for (const { fonte, bonus } of equipamento) {
    if (bonus.rd) reducaoDanoParts.push({ source: fonte, value: bonus.rd });
  }
  if (buff('reducaoDano')) reducaoDanoParts.push({ source: 'Buffs', value: buff('reducaoDano') });
  if (has('pluma') && cs.pluma.some((e) => e.key === 'rd')) {
    reducaoDanoParts.push({ source: 'Pluma', value: 2 });
  }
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

  const equipMov = equipamento.reduce((a, x) => a + x.bonus.movimento, 0);
  const movimento = armaduraPesada
    ? 1
    : Math.max(0, Math.floor((movement(attr.AGI.total) + buff('movimento') + equipMov) * movMult));
  const pvAtual = f.vitais.pvAtual;

  // ----- points to distribute -----
  const gains = gainsUpTo(level);
  const combatSpent = COMBAT_ATTRS.reduce((a, { key }) => a + n(f.combate[key].base), 0);
  const socialSpent = SOCIAL_SKILLS.reduce((a, { key }) => a + n(f.social[key].pontos), 0);
  const points = {
    combatExpected: STARTING_COMBAT_POINTS + gains.combat + trocas,
    combatSpent,
    socialExpected: STARTING_SOCIAL_POINTS + gains.social - trocas,
    socialSpent,
    feats: gains.feats,
  };

  const warnings: string[] = [];
  if (armaduraPesada) {
    warnings.push(
      `${f.equipamento.armadura.nome} requer ${armorBonus?.requerFor} FOR (você tem ${attrTotals.FOR}): sem redução de dano e movimento 1.`,
    );
  }
  if (level === 1 && !npc) {
    for (const { key, label } of COMBAT_ATTRS) {
      const v = f.combate[key].base;
      if (typeof v === 'number' && (v < STARTING_COMBAT_MIN || v > STARTING_COMBAT_MAX)) {
        warnings.push(`${label} ${v}: na criação cada Habilidade de Combate fica entre 1 e 5.`);
      }
    }
  }
  if (!npc && combatSpent !== points.combatExpected && combatSpent > 0) {
    const diff = points.combatExpected - combatSpent;
    warnings.push(
      diff > 0
        ? `Faltam distribuir ${diff} ponto(s) de combate (${combatSpent}/${points.combatExpected}).`
        : `${-diff} ponto(s) de combate a mais que o esperado (${combatSpent}/${points.combatExpected}).`,
    );
  }
  if (!npc && socialSpent !== points.socialExpected && socialSpent > 0) {
    const diff = points.socialExpected - socialSpent;
    warnings.push(
      diff > 0
        ? `Faltam distribuir ${diff} ponto(s) sociais (${socialSpent}/${points.socialExpected}).`
        : `${-diff} ponto(s) sociais a mais que o esperado (${socialSpent}/${points.socialExpected}).`,
    );
  }

  // ----- class rules -----
  const maxPersonas = cdef
    ? cdef.maxPersonas({ level, combatGains: gainsNow.combat + trocas })
    : null;
  const maxTypes = cdef?.maxTypes ?? 3;
  const maxSpells = cdef?.maxSpells ?? 16;
  const trocasPermitidas =
    key === 'supressor' ? level - 1 : key === 'inocente' ? Math.floor(level / 2) : null;
  if (cdef) {
    if (maxPersonas !== null && sheet.personas.length > maxPersonas) {
      warnings.push(
        `${cdef.nome}: até ${maxPersonas} Persona(s); a ficha tem ${sheet.personas.length}.`,
      );
    }
    if (trocasPermitidas !== null && trocas > trocasPermitidas) {
      warnings.push(
        `Trocas de ponto social por combate: ${trocas}, mas o nível só permite ${trocasPermitidas}.`,
      );
    }
    sheet.personas.forEach((p, i) => {
      const nome = p.nome || `Persona ${i + 1}`;
      const spells = p.magias.length;
      if (spells > maxSpells) warnings.push(`${nome}: ${spells} magias (limite ${maxSpells}).`);
      if (key === 'navi') {
        const bad = p.tipos.filter((t) => !['Intel', 'Status', 'Buff', 'Debuff'].includes(t));
        if (bad.length)
          warnings.push(
            `${nome}: Navi só usa Intel, Status, Buff e Debuff (tem ${bad.join(', ')}).`,
          );
      }
      if (key === 'desconvidado' && p.inicial && p.tipos.length > 2) {
        warnings.push(`${nome}: Personas Iniciais do Desconvidado têm até 2 Tipos.`);
      }
    });
    if (gula) {
      warnings.push(
        `Gula Cognitiva: Banquete ${banqueteTotal} > Nível ${level}. Energia máx. pela metade, −1d4 Energia por turno, −3 Tier Social nos testes.`,
      );
    }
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
    danoArma: weaponDamage(f.equipamento.arma.dano, attrTotals),
    equipamento,
    armaduraPesada,
    iniciativa: initiativeBonus(attr.AGI.total) + buff('iniciativa'),
    movimento,
    danoPorTurno: Math.ceil((pvMax * danoPct) / 100),
    inDeathsDoor: pvAtual !== null && pvAtual <= 0,
    classe: {
      def: cdef,
      maxPersonas,
      maxTypes,
      maxSpells,
      trocasPermitidas,
      sombraPmGanho: 3 + gainsNow.social,
      banqueteTotal,
      gula,
      plumaSlots: plumaSlots(level),
      berserkAtivos,
    },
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
