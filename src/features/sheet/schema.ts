/**
 * Character sheet document, stored as JSON in `characters.data`.
 * Mirrors docs/design/vagalumes-layout (Ficha / Informações / Persona) plus the fields the
 * rulebook needs that the layout lacked. Keys are Portuguese to match the UI.
 *
 * Stored documents may be partial or older; always read them through `normalizeSheet`.
 */

export const COMBAT_ATTRS = [
  { key: 'FOR', label: 'Força' },
  { key: 'TEC', label: 'Técnica' },
  { key: 'VIT', label: 'Vitalidade' },
  { key: 'MAG', label: 'Magia' },
  { key: 'AGI', label: 'Agilidade' },
  { key: 'SOR', label: 'Sorte' },
] as const;
export type CombatAttr = (typeof COMBAT_ATTRS)[number]['key'];

export const SOCIAL_SKILLS = [
  { key: 'conhecimento', label: 'Conhecimento' },
  { key: 'disciplina', label: 'Disciplina' },
  { key: 'empatia', label: 'Empatia' },
  { key: 'charme', label: 'Charme' },
  { key: 'expressao', label: 'Expressão' },
  { key: 'coragem', label: 'Coragem' },
] as const;
export type SocialSkill = (typeof SOCIAL_SKILLS)[number]['key'];

/**
 * What a buff can modify. Combat buffs add to the attribute; social buffs add Grau (tier).
 * Add new targets here (e.g. PV máx., Red. de dano, Iniciativa) and
 * handle them in `derive()`; stored buffs and the UI pick them up automatically.
 */
export const BUFF_TARGETS = [
  ...COMBAT_ATTRS.map((a) => ({ key: a.key, label: `${a.label} (${a.key})`, group: 'Combate' })),
  ...SOCIAL_SKILLS.map((s) => ({ key: s.key, label: `${s.label} (Grau)`, group: 'Social' })),
  { key: 'pvMax', label: 'PV máximo', group: 'Outros' },
  { key: 'energiaMax', label: 'Energia máxima', group: 'Outros' },
  { key: 'reducaoDano', label: 'Redução de dano', group: 'Outros' },
  { key: 'iniciativa', label: 'Iniciativa', group: 'Outros' },
  { key: 'movimento', label: 'Movimento', group: 'Outros' },
] as const;
export type BuffTarget = (typeof BUFF_TARGETS)[number]['key'];

export function buffTargetLabel(key: string): string {
  return BUFF_TARGETS.find((t) => t.key === key)?.label ?? key;
}

export const ARCANAS = [
  '0 · O Louco',
  'I · O Mago',
  'II · A Sacerdotisa',
  'III · A Imperatriz',
  'IV · O Imperador',
  'V · O Hierofante',
  'VI · Os Enamorados',
  'VII · O Carro',
  'VIII · A Justiça',
  'IX · O Eremita',
  'X · A Roda da Fortuna',
  'XI · A Força',
  'XII · O Enforcado',
  'XIII · A Morte',
  'XIV · A Temperança',
  'XV · O Diabo',
  'XVI · A Torre',
  'XVII · A Estrela',
  'XVIII · A Lua',
  'XIX · O Sol',
  'XX · O Julgamento',
  'XXI · O Mundo',
] as const;

/** Classes from the Livro Base and Oceano das Almas. `maxPersonas` is a hint, never a hard limit. */
export const CLASSES = [
  { name: 'Emergente', source: 'Livro Base', maxPersonas: 1 },
  { name: 'Carta-Coringa', source: 'Livro Base', maxPersonas: 8 },
  { name: 'Sombra', source: 'Livro Base', maxPersonas: 1 },
  { name: 'Supressor', source: 'Livro Base', maxPersonas: 1 },
  { name: 'Tocha', source: 'Livro Base', maxPersonas: null },
  { name: 'Inocente (Supressor)', source: 'Oceano das Almas', maxPersonas: 1 },
  { name: 'Desconvidado (Carta-Coringa)', source: 'Oceano das Almas', maxPersonas: 8 },
  { name: 'Carta Q (Carta-Coringa)', source: 'Oceano das Almas', maxPersonas: 8 },
  { name: 'Devil Summoner', source: 'Oceano das Almas', maxPersonas: null },
  { name: 'Atendente', source: 'Oceano das Almas', maxPersonas: null },
  { name: 'Usuário Artificial', source: 'Oceano das Almas', maxPersonas: 1 },
  { name: 'Nahobino', source: 'Oceano das Almas', maxPersonas: 1 },
  { name: 'Navi', source: 'Oceano das Almas', maxPersonas: 1 },
  { name: 'Marebito', source: 'Oceano das Almas', maxPersonas: null },
  { name: 'Mirage Master', source: 'Oceano das Almas', maxPersonas: null },
] as const;

export const PERSONA_TYPES = [
  'Físico',
  'Fogo',
  'Gelo',
  'Vento',
  'Raio',
  'Nuclear',
  'Psicocinese',
  'Luz',
  'Trevas',
  'Onipotente',
  'Buff',
  'Debuff',
  'Cura',
  'Status',
  'Intel',
  'Água',
  'Terra',
  'Navi',
] as const;

export const RESISTANCE_KEYS = [
  { key: 'fogo', label: 'Fogo' },
  { key: 'fisico', label: 'Físico' },
  { key: 'arma', label: 'Arma' },
  { key: 'gelo', label: 'Gelo' },
  { key: 'eletrico', label: 'Elétrico' },
  { key: 'vento', label: 'Vento' },
  { key: 'psiquico', label: 'Psíquico' },
  { key: 'nuclear', label: 'Nuclear' },
  { key: 'luz', label: 'Luz' },
  { key: 'trevas', label: 'Trevas' },
  { key: 'status', label: 'Status' },
  { key: 'intel', label: 'Intel' },
] as const;
export type ResistanceKey = (typeof RESISTANCE_KEYS)[number]['key'];

export const RESISTANCE_VALUES = ['', 'Fraco', 'Resiste', 'Anula', 'Reflete', 'Absorve'] as const;

export const WEEKDAYS = [
  { key: 'dom', label: 'Dom' },
  { key: 'seg', label: 'Seg' },
  { key: 'ter', label: 'Ter' },
  { key: 'qua', label: 'Qua' },
  { key: 'qui', label: 'Qui' },
  { key: 'sex', label: 'Sex' },
  { key: 'sab', label: 'Sáb' },
] as const;

export const TALENT_LEVELS = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20] as const;

export const BIO_SECTIONS = [
  {
    title: 'Dados pessoais',
    fields: [
      ['apelidos', 'Apelido(s)'],
      ['pronomes', 'Pronomes'],
      ['aniversario', 'Aniversário'],
      ['idade', 'Idade'],
      ['signo', 'Signo'],
      ['idiomas', 'Idiomas'],
    ],
  },
  {
    title: 'Origem e passado',
    fields: [
      ['cidadeNatal', 'Cidade natal'],
      ['pais', 'Pais / Responsáveis'],
      ['educacao', 'Educação formal'],
      ['experiencias', 'Experiências'],
      ['eventos', 'Eventos marcantes'],
    ],
  },
  {
    title: 'Personalidade',
    fields: [
      ['medos', 'Medos'],
      ['ambicao', 'Ambição'],
      ['sonho', 'Sonho'],
      ['filosofia', 'Filosofia'],
    ],
  },
  {
    title: 'Aparência',
    fields: [
      ['altura', 'Altura'],
      ['peso', 'Peso'],
      ['porte', 'Porte físico'],
      ['cabelo', 'Cabelo'],
      ['olhos', 'Olhos'],
      ['roupas', 'Roupas'],
      ['piercings', 'Piercings / Tatuagens'],
      ['cicatrizes', 'Cicatrizes'],
    ],
  },
  {
    title: 'Gostos',
    fields: [
      ['hobbies', 'Hobbies'],
      ['comida', 'Comida'],
      ['musica', 'Música'],
      ['televisao', 'Televisão'],
      ['literatura', 'Literatura'],
    ],
  },
  {
    title: 'Condição de vida',
    fields: [
      ['financas', 'Situação financeira'],
      ['moradia', 'Moradia'],
    ],
  },
] as const;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** `null` on a number means "empty" (or "automatic" for derived values). */
export type Num = number | null;

export interface Weapon {
  nome: string;
  dano: string;
  alcance: string;
  efeito: string;
}

export interface Spell {
  nome: string;
  grau: string;
  tipo: string;
  categoria: string;
  alvo: string;
  efeito: string;
  usosAtual: Num;
  usosMax: Num;
  reprimidas: Num;
}

export interface Persona {
  nome: string;
  /** Starting Persona (Desconvidado has two). */
  inicial: boolean;
  arte: string | null;
  nivel: Num;
  pm: Num;
  arcana: string;
  conviccao: string;
  tipos: string[];
  habilidadeNatural: string;
  resistencias: Record<ResistanceKey, string>;
  bonusCombate: Record<CombatAttr, Num>;
  bonusSocial: Record<SocialSkill, Num>;
  magias: Spell[];
  notas: string;
}

/**
 * A temporary modifier. `id` is stable so later features (GM-applied buffs, automatic
 * expiry per round) can refer to a specific buff.
 */
/** An active status affliction. `key` points to a status definition (book or table). */
export interface StatusEntry {
  id: string;
  key: string;
  /** Name kept for display if the definition is later removed. */
  nome: string;
  ativo: boolean;
  /** Rounds remaining; null = until removed. */
  rodadas: Num;
}

export interface Buff {
  id: string;
  nome: string;
  alvo: string; // a BuffTarget key; unknown keys are kept but ignored by derive()
  valor: Num;
  ativo: boolean;
  /** Rounds remaining; null = until removed. */
  duracao: Num;
}

/**
 * A permanent, plain increase of a combat attribute or of a social skill's points (an item,
 * training, a blessing). Adds to the attribute's bonus like a buff; never shown as an effect.
 */
export interface FixedIncrease {
  id: string;
  origem: string;
  alvo: string; // a CombatAttr or SocialSkill key
  valor: Num;
}

/** Generic named entry used by class sections (spell cards, shards, essences…). */
export interface ClassEntry {
  id: string;
  nome: string;
  nota: string;
  /** Tier/level/value depending on the section. */
  valor: Num;
  usada: boolean;
}

/** Marebito: a bonus copied from a Shadow by Banquete das Sombras. */
export interface BanqueteEntry {
  id: string;
  sombra: string;
  nivel: Num;
  bonus: Record<CombatAttr, Num>;
}

/** Everything class-specific. Sections only read the parts they own. */
export interface ClassState {
  /** Limited-use powers: uses spent, and the level they were spent at (for "por nível"). */
  usos: Record<string, { usados: number; nivel: Num }>;
  /** Point pools (PMA, Pontos de Recuperação, Contadores Cognitivos…). */
  reservas: Record<string, Num>;
  /** Supressor/Inocente: social points traded for combat points. */
  trocas: Num;
  /** Supressor Modo Orguia / Inocente Poder dos Monolitos currently active. */
  frenesiAtivo: boolean;
  /** Emergente: Cartas de Magia (valor = Tier). */
  cartasMagia: ClassEntry[];
  /** Sombra: Essência Cognitiva (own Natural Ability, PM and deck). */
  sombra: { habilidadeNatural: string; pm: Num; magias: Spell[] };
  /** Tocha: chosen Pluma effects; `alvo` = attribute/skill for the +1/+4 options. */
  pluma: { key: string; alvo: string }[];
  /** Usuário Artificial: active Berserk bonuses; `alvo` = "FOR,AGI" or a social skill. */
  berserk: { key: string; alvo: string }[];
  /** Marebito */
  banquete: BanqueteEntry[];
  inibidorHoje: boolean;
  /** Mirage Master: times each Realização tier was taken; current Contact. */
  realizacao: Record<string, Num>;
  contato: string;
  /** Navi: chosen Navi spells; last Oráculo roll. */
  naviMagias: string[];
  oraculo: Num;
  /** Carta Q: Sub Persona index and the chosen benefit. */
  subPersona: number | null;
  subBeneficio: '' | 'magias' | 'afinidades';
  subMagias: string[];
  subAfinidades: Record<string, string>;
  /** Devil Summoner */
  comp: string;
  shards: ClassEntry[];
  /** Atendente: Compendium pages (Última Página). */
  paginas: ClassEntry[];
  /** Nahobino */
  essencias: ClassEntry[];
  sabreTipo: string;
}

export interface Item {
  nome: string;
  qtd: Num;
  /** What it does (filled when imported from the compendium). */
  efeito: string;
}

export interface Sheet {
  ficha: {
    identidade: {
      personagem: string;
      jogador: string;
      classe: string;
      arcana: string;
      nivel: Num;
      retrato: string | null;
    };
    combate: Record<CombatAttr, { base: Num }>;
    buffs: Buff[];
    aumentos: FixedIncrease[];
    status: StatusEntry[];
    equipamento: {
      arma: Weapon;
      armadura: { nome: string; reducao: string; efeito: string };
      acessorio: { nome: string; efeito: string };
    };
    vitais: {
      pvAtual: Num;
      pvMax: Num; // null = automatic
      energiaAtual: Num;
      energiaMax: Num; // null = automatic
      reducaoDano: Num;
      cargasSorte: Num;
      marcadores: [boolean, boolean, boolean];
    };
    condicoes: string;
    /**
     * pontos = base (from the level-up distribution); adicionais = earned in play.
     * grau = the Tier set directly, on NPC sheets only (null = from the points).
     */
    social: Record<SocialSkill, { pontos: Num; adicionais: Num; titulo: string; grau: Num }>;
    personaAtiva: number | null;
    /** Last level whose gains the player has seen (for the level-up notice). */
    nivelVisto: Num;
    classe: ClassState;
  };
  informacoes: {
    progresso: {
      exp: Num;
      pr: Num;
      prPorBloco: Num;
      trabalho: string;
      /** Social skill key the job uses (sets PR per block). */
      pericia: string;
      blocos: Record<(typeof WEEKDAYS)[number]['key'], Num>;
      talentos: Record<string, string>; // "2".."20"
      talentosExtras: string[];
    };
    inventario: {
      armaSecundaria: Weapon;
      equipamentoDiverso: string;
      itens: Item[];
      notas: string;
    };
    vinculos: {
      relacionamento: string;
      fama: string;
      aliados: string;
      rivais: string;
    };
    biografia: Record<string, string>;
  };
  personas: Persona[];
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const weapon = (): Weapon => ({ nome: '', dano: '', alcance: '', efeito: '' });

const record = <K extends string, V>(keys: readonly K[], make: () => V): Record<K, V> =>
  Object.fromEntries(keys.map((k) => [k, make()])) as Record<K, V>;

const combatKeys = COMBAT_ATTRS.map((a) => a.key);
const socialKeys = SOCIAL_SKILLS.map((s) => s.key);

export function emptySpell(): Spell {
  return {
    nome: '',
    grau: '',
    tipo: '',
    categoria: '',
    alvo: '',
    efeito: '',
    usosAtual: null,
    usosMax: null,
    reprimidas: null,
  };
}

export function emptyPersona(): Persona {
  return {
    nome: '',
    inicial: false,
    arte: null,
    nivel: null,
    pm: null,
    arcana: '',
    conviccao: '',
    tipos: [],
    habilidadeNatural: '',
    resistencias: record(
      RESISTANCE_KEYS.map((r) => r.key),
      () => '',
    ),
    bonusCombate: record(combatKeys, () => null),
    bonusSocial: record(socialKeys, () => null),
    magias: [],
    notas: '',
  };
}

export function newStatus(key: string, nome: string): StatusEntry {
  return { id: crypto.randomUUID(), key, nome, ativo: true, rodadas: null };
}

export function newBuff(alvo: string, valor: Num, nome = ''): Buff {
  return { id: crypto.randomUUID(), nome, alvo, valor, ativo: true, duracao: null };
}

export function newIncrease(alvo: string, valor: Num, origem = ''): FixedIncrease {
  return { id: crypto.randomUUID(), origem, alvo, valor };
}

export function emptyClassEntry(nome = '', valor: Num = null): ClassEntry {
  return { id: crypto.randomUUID(), nome, nota: '', valor, usada: false };
}

export function emptyClassState(): ClassState {
  return {
    usos: {},
    reservas: {},
    trocas: null,
    frenesiAtivo: false,
    cartasMagia: [],
    sombra: { habilidadeNatural: '', pm: null, magias: [] },
    pluma: [],
    berserk: [],
    banquete: [],
    inibidorHoje: false,
    realizacao: {},
    contato: '',
    naviMagias: [],
    oraculo: null,
    subPersona: null,
    subBeneficio: '',
    subMagias: [],
    subAfinidades: {},
    comp: '',
    shards: [],
    paginas: [],
    essencias: [],
    sabreTipo: '',
  };
}

export function emptyItem(): Item {
  return { nome: '', qtd: null, efeito: '' };
}

export function emptySheet(): Sheet {
  return {
    ficha: {
      // nivel null = automatic from EXP
      identidade: {
        personagem: '',
        jogador: '',
        classe: '',
        arcana: '',
        nivel: null,
        retrato: null,
      },
      combate: record(combatKeys, () => ({ base: null })),
      buffs: [],
      aumentos: [],
      status: [],
      equipamento: {
        arma: weapon(),
        armadura: { nome: '', reducao: '', efeito: '' },
        acessorio: { nome: '', efeito: '' },
      },
      vitais: {
        pvAtual: null,
        pvMax: null,
        energiaAtual: null,
        energiaMax: null,
        reducaoDano: null,
        cargasSorte: null,
        marcadores: [false, false, false],
      },
      condicoes: '',
      social: record(socialKeys, () => ({
        pontos: null,
        adicionais: null,
        titulo: '',
        grau: null,
      })),
      personaAtiva: 0,
      nivelVisto: null,
      classe: emptyClassState(),
    },
    informacoes: {
      progresso: {
        exp: null,
        pr: 5,
        prPorBloco: null,
        trabalho: '',
        pericia: '',
        blocos: record(
          WEEKDAYS.map((d) => d.key),
          () => null,
        ),
        talentos: Object.fromEntries(TALENT_LEVELS.map((l) => [String(l), ''])),
        talentosExtras: ['', ''],
      },
      inventario: {
        armaSecundaria: weapon(),
        equipamentoDiverso: '',
        itens: [],
        notas: '',
      },
      vinculos: {
        relacionamento: '',
        fama: '',
        aliados: '',
        rivais: '',
      },
      biografia: Object.fromEntries(
        BIO_SECTIONS.flatMap((s) => s.fields.map(([key]) => [key, ''])),
      ),
    },
    personas: [emptyPersona()],
  };
}

// ---------------------------------------------------------------------------
// Normalization: fill whatever is missing from a stored (possibly partial) document.
// ---------------------------------------------------------------------------

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Deep-merges `stored` over `defaults`: objects merge key by key, everything else is taken
 * from `stored` when it has the same JSON kind (array/object/primitive) as the default.
 * Arrays are taken as stored; their elements are normalized by the caller when needed.
 */
export function mergeDefaults<T>(defaults: T, stored: unknown): T {
  if (stored === undefined) return defaults;
  if (isPlainObject(defaults)) {
    if (!isPlainObject(stored)) return defaults;
    const out: Record<string, unknown> = { ...stored };
    for (const [k, v] of Object.entries(defaults)) out[k] = mergeDefaults(v, stored[k]);
    return out as T;
  }
  if (Array.isArray(defaults)) return (Array.isArray(stored) ? stored : defaults) as T;
  // Primitive default: accept stored primitives (and null for nullable fields).
  if (stored === null || typeof stored !== 'object') return stored as T;
  return defaults;
}

export function normalizeSheet(stored: unknown): Sheet {
  const base = emptySheet();
  const sheet = mergeDefaults(base, stored);

  const vitais = sheet.ficha.vitais;
  vitais.marcadores = [0, 1, 2].map((i) => Boolean(vitais.marcadores[i])) as [
    boolean,
    boolean,
    boolean,
  ];

  sheet.ficha.buffs = sheet.ficha.buffs
    .map((b) =>
      mergeDefaults<Buff>(
        { id: '', nome: '', alvo: '', valor: null, ativo: true, duracao: null },
        b,
      ),
    )
    .map((b) => ({ ...b, ativo: Boolean(b.ativo) }));

  sheet.ficha.status = sheet.ficha.status
    .map((st) =>
      mergeDefaults<StatusEntry>({ id: '', key: '', nome: '', ativo: true, rodadas: null }, st),
    )
    .map((st) => ({ ...st, ativo: Boolean(st.ativo) }));

  const cls = sheet.ficha.classe;
  const entry = (e: unknown) =>
    mergeDefaults<ClassEntry>({ id: '', nome: '', nota: '', valor: null, usada: false }, e);
  cls.cartasMagia = cls.cartasMagia.map(entry);
  cls.shards = cls.shards.map(entry);
  cls.paginas = cls.paginas.map(entry);
  cls.essencias = cls.essencias.map(entry);
  cls.sombra.magias = cls.sombra.magias.map((m) => mergeDefaults(emptySpell(), m));
  cls.pluma = cls.pluma.map((x) => mergeDefaults({ key: '', alvo: '' }, x));
  cls.berserk = cls.berserk.map((x) => mergeDefaults({ key: '', alvo: '' }, x));
  cls.banquete = cls.banquete.map((b) =>
    mergeDefaults<BanqueteEntry>(
      { id: '', sombra: '', nivel: null, bonus: record(combatKeys, () => null) },
      b,
    ),
  );
  cls.naviMagias = cls.naviMagias.filter((x): x is string => typeof x === 'string');
  cls.subMagias = cls.subMagias.filter((x): x is string => typeof x === 'string');

  sheet.informacoes.inventario.itens = sheet.informacoes.inventario.itens.map((it) =>
    mergeDefaults(emptyItem(), it),
  );

  sheet.personas = sheet.personas.map((p) => {
    const persona = mergeDefaults(emptyPersona(), p);
    persona.tipos = persona.tipos.filter((t): t is string => typeof t === 'string');
    persona.magias = persona.magias.map((m) => mergeDefaults(emptySpell(), m));
    return persona;
  });

  return sheet;
}

export function classInfo(name: string) {
  return CLASSES.find((c) => c.name === name) ?? null;
}
