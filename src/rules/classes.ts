/**
 * Class-specific rules (Livro Base + Oceano das Almas) as data.
 * Summaries are short paraphrases for reminders; numbers that change the sheet are applied by
 * `derive()` and the class sections. Variants inherit nothing automatically: each variant lists
 * its own powers (as in the book, they replace the base class powers).
 */

export type ResetKind = 'dia' | 'combate' | 'nivel' | 'nunca';

export const RESET_LABEL: Record<ResetKind, string> = {
  dia: 'por dia',
  combate: 'por combate',
  nivel: 'por nível',
  nunca: '',
};

/** Limited-use power: the sheet stores how many uses were spent. */
export interface UsesDef {
  id: string;
  nome: string;
  max: number | ((level: number) => number);
  reset: ResetKind;
  resumo: string;
}

/** A pool of points the player adds to and spends (PMA, Pontos de Recuperação…). */
export interface PoolDef {
  id: string;
  nome: string;
  /** Upper limit (null = none). */
  max: ((level: number) => number) | null;
  /** On reset, the pool goes back to 0. */
  reset: ResetKind;
  resumo: string;
}

/** A power that is just a reminder. */
export interface InfoDef {
  nome: string;
  resumo: string;
}

/** Special sections with their own UI (see src/features/sheet/class/). */
export type SectionKind =
  | 'orguia'
  | 'monolitos'
  | 'cartasMagia'
  | 'essenciaSombra'
  | 'pluma'
  | 'berserk'
  | 'banquete'
  | 'realizacao'
  | 'navi'
  | 'subPersona'
  | 'desconvidado'
  | 'devilSummoner'
  | 'atendente'
  | 'nahobino'
  | 'trocaPontos';

export interface ClassDef {
  key: string;
  /** Name as stored in `ficha.identidade.classe`. */
  nome: string;
  base?: string;
  /** Max Personas (null = no limit); may depend on level/combat gains. */
  maxPersonas: (ctx: { level: number; combatGains: number }) => number | null;
  /** Max Types for the starting Persona(s). */
  maxTypes: number;
  /** Max spells in a deck (default 16 in the book). */
  maxSpells?: number;
  uses: UsesDef[];
  pools: PoolDef[];
  info: InfoDef[];
  sections: SectionKind[];
}

const always = (n: number | null) => () => n;

export const CLASS_DEFS: ClassDef[] = [
  {
    key: 'emergente',
    nome: 'Emergente',
    maxPersonas: always(1),
    maxTypes: 4,
    uses: [
      {
        id: 'cognicao',
        nome: 'Cognição Receptiva',
        max: 1,
        reset: 'combate',
        resumo: 'Ao dar o golpe final numa Sombra, a Persona ganha PM = metade do nível dela.',
      },
    ],
    pools: [],
    info: [
      { nome: 'Vínculo Emergente', resumo: 'Só invoca a Persona Inicial; não adquire novas.' },
      {
        nome: 'Poder Focado',
        resumo: 'A Persona Inicial pode ter até 4 Tipos (ou abrir mão de 3 e começar no Nv. 4).',
      },
    ],
    sections: ['cartasMagia'],
  },
  {
    key: 'carta-coringa',
    nome: 'Carta-Coringa',
    maxPersonas: always(8),
    maxTypes: 3,
    uses: [],
    pools: [],
    info: [
      {
        nome: 'Versatilidade Inigualável',
        resumo: 'Até 8 Personas ao mesmo tempo, uma ativa por vez.',
      },
      {
        nome: 'Borboleta Social',
        resumo: '+1 Tier Social ao negociar com Sombra da mesma Arcana da Persona ativa.',
      },
      {
        nome: 'Tudo Será Revelado',
        resumo: 'Ativa a Propagação Arcana de qualquer Persona ativa.',
      },
      { nome: 'Convidado Especial', resumo: 'Fusão, Sacrifício e Alojamento na Velvet Room.' },
    ],
    sections: [],
  },
  {
    key: 'sombra',
    nome: 'Sombra',
    maxPersonas: always(1),
    maxTypes: 3,
    uses: [
      {
        id: 'copiarHabilidade',
        nome: 'Copiar Habilidade Natural',
        max: 1,
        reset: 'nivel',
        resumo: 'Troca a Habilidade Natural separada pela de uma Persona do grupo.',
      },
    ],
    pools: [],
    info: [
      {
        nome: 'Forma Verdadeira',
        resumo:
          'Começa com o Feito Explorador. Pode gastar 1 Energia para dar a categoria Realizada a uma magia.',
      },
    ],
    sections: ['essenciaSombra'],
  },
  {
    key: 'supressor',
    nome: 'Supressor',
    maxPersonas: always(1),
    maxTypes: 3,
    uses: [
      {
        id: 'frenesi',
        nome: 'Modo Orguia',
        max: 1,
        reset: 'dia',
        resumo:
          '+2 FOR, MAG, TEC e AGI por 3 rodadas; o primeiro Crítico não gasta Carga de Sorte. Ao acabar: perde metade da Energia máx. e fica em Choque até o próximo turno.',
      },
    ],
    pools: [],
    info: [
      {
        nome: 'Aprendizado Lento',
        resumo:
          'Em atividades que sobem Habilidade Social, role 1d8 − Tier atual; com 1 ou menos, pague 1 PA ou perca o ganho.',
      },
    ],
    sections: ['orguia', 'trocaPontos'],
  },
  {
    key: 'tocha',
    nome: 'Tocha',
    maxPersonas: always(null),
    maxTypes: 3,
    uses: [],
    pools: [],
    info: [
      {
        nome: 'Existência Maleável',
        resumo:
          'A cada 2 níveis (a partir do 2), adiciona uma Persona do bestiário de nível ≤ ao seu. Troca de forma como um Carta-Coringa, sem limite de estoque.',
      },
      {
        nome: 'Os Dois Mundos',
        resumo:
          'Ao falhar o teste de VIT em Portas da Morte, aliados podem usar Interromper para você rolar de novo.',
      },
    ],
    sections: ['pluma'],
  },
  {
    key: 'inocente',
    nome: 'Inocente (Supressor)',
    base: 'supressor',
    maxPersonas: always(1),
    maxTypes: 3,
    uses: [
      {
        id: 'frenesi',
        nome: 'Poder dos Monolitos',
        max: 1,
        reset: 'dia',
        resumo:
          '+2 FOR, MAG, TEC e AGI por 3 rodadas; Crítico sem gastar Carga de Sorte. Ao acabar: perde metade da Energia máx. e fica Derrubado até o próximo turno.',
      },
    ],
    pools: [],
    info: [
      {
        nome: 'Vasta Base de Dados',
        resumo:
          'Ação Livre: Reprima um uso de magia para, até o fim do turno, conjurar qualquer magia Ativa do mesmo Tipo e Tier.',
      },
      {
        nome: 'Mundos de Distância',
        resumo:
          '−1 Tier Social ao negociar com Sombras; ao falhar, +1 HDC contra ela até seu próximo turno.',
      },
    ],
    sections: ['monolitos', 'trocaPontos'],
  },
  {
    key: 'desconvidado',
    nome: 'Desconvidado (Carta-Coringa)',
    base: 'carta-coringa',
    maxPersonas: always(4),
    maxTypes: 2,
    uses: [],
    pools: [],
    info: [
      {
        nome: 'Firmeza Cognitiva',
        resumo:
          'Só equipa as Personas Iniciais e Definitivas; carrega até 4. Fusão de uma Inicial com uma negociada mantém Arcana, Convicção e status de Inicial.',
      },
      {
        nome: 'Reversa Furiosa',
        resumo:
          'Negociação com Falha/Nada não gasta a ação, mas você não negocia de novo na rodada.',
      },
    ],
    sections: ['desconvidado'],
  },
  {
    key: 'carta-q',
    nome: 'Carta Q (Carta-Coringa)',
    base: 'carta-coringa',
    maxPersonas: always(8),
    maxTypes: 3,
    uses: [],
    pools: [],
    info: [
      {
        nome: 'Saudade e Instinto',
        resumo: '+1 em negociações quando a Arcana da Inicial ou da Sub Persona é a do alvo.',
      },
      { nome: 'Convite à Liberdade', resumo: 'Fusão, Sacrifício e Alojamento na Velvet Room.' },
    ],
    sections: ['subPersona'],
  },
  {
    key: 'devil-summoner',
    nome: 'Devil Summoner',
    // 3 demons, +1 per permanent combat skill improvement.
    maxPersonas: ({ combatGains }) => 3 + combatGains,
    maxTypes: 3,
    uses: [
      {
        id: 'overclock',
        nome: 'Overclock',
        max: 1,
        reset: 'combate',
        resumo:
          'Conjure uma magia do deck de outro Demônio da lista como se fosse do atual (1 Energia + custo normal; não gasta o uso).',
      },
      {
        id: 'grandesLordes',
        nome: 'Essência dos Grandes Lordes',
        max: 1,
        reset: 'dia',
        resumo:
          'Usar um Shard de Tirano pelo Overclock (Habilidade Natural do Tirano por 3 rodadas, ou magia Tier 5 por 4 Energia).',
      },
    ],
    pools: [],
    info: [
      {
        nome: 'Laplace',
        resumo:
          'Invoca Demônios pelo COMP. Sem o COMP, não invoca nenhum (recupera zerando o próximo ganho de PR).',
      },
    ],
    sections: ['devilSummoner'],
  },
  {
    key: 'atendente',
    nome: 'Atendente',
    maxPersonas: always(null),
    maxTypes: 3,
    uses: [
      {
        id: 'grimorio',
        nome: 'Atualizando o Grimório',
        max: 1,
        reset: 'combate',
        resumo:
          'Ação Rápida: marque uma Sombra; ao ser derrotada, ganhe Pontos de Recuperação = Tier dela.',
      },
    ],
    pools: [
      {
        id: 'recuperacao',
        nome: 'Pontos de Recuperação',
        max: null,
        reset: 'dia',
        resumo:
          'Gaste Tier da magia para recuperar 1 uso dela, ou 2×X para recuperar X Energia. Somem ao dormir.',
      },
    ],
    info: [
      {
        nome: 'Portadores do Compêndio',
        resumo:
          'Conjure uma magia Ativa do deck de outro Usuário pagando o custo de Energia (não gasta o uso dele).',
      },
    ],
    sections: ['atendente'],
  },
  {
    key: 'artificial',
    nome: 'Usuário Artificial',
    maxPersonas: always(1),
    maxTypes: 3,
    uses: [
      {
        id: 'instabilidade',
        nome: 'Instabilidade Amorfa',
        max: 2,
        reset: 'nivel',
        resumo:
          'Imitar técnicas de uma Sombra (chance 40 + HAB + TEC %). No sucesso, ganha PMA = metade do nível dela.',
      },
    ],
    pools: [
      {
        id: 'pma',
        nome: 'PMA (Pontos de Magia Artificiais)',
        max: null,
        reset: 'dia',
        resumo: 'Compram magias dos Tipos da Sombra imitada. Somem no fim do dia.',
      },
    ],
    info: [
      {
        nome: 'Almas que Perduram',
        resumo: 'Debuffs de Raku, Suku e Taru duram 1 rodada a menos em você.',
      },
    ],
    sections: ['berserk'],
  },
  {
    key: 'nahobino',
    nome: 'Nahobino',
    maxPersonas: always(1),
    maxTypes: 3,
    maxSpells: 24,
    uses: [],
    pools: [],
    info: [
      { nome: 'Gouitsujin', resumo: 'Conjura magias sem invocar a Persona (efeito visual).' },
      { nome: 'Proficiência Divina', resumo: 'Pode ter até 24 magias.' },
    ],
    sections: ['nahobino'],
  },
  {
    key: 'navi',
    nome: 'Navi',
    maxPersonas: always(1),
    maxTypes: 4,
    uses: [
      {
        id: 'aegis',
        nome: 'Orgulhoso Aegis',
        max: 1,
        reset: 'combate',
        resumo:
          'Quando sua magia de redução evita dano de um alvo, ganhe PM = metade do seu Nível.',
      },
    ],
    pools: [
      {
        id: 'contadores',
        nome: 'Contadores Cognitivos',
        max: null,
        reset: 'nunca',
        resumo: 'Gastos por magias Navi (Zero Set, Hackear Posições, Refrão…).',
      },
    ],
    info: [
      {
        nome: 'Pureza de Propósito',
        resumo:
          'Tipos só entre Intel, Status, Buff e Debuff (pode ter os 4; +1 nível de Persona por Tipo não escolhido). Resistência em qualquer Tipo.',
      },
    ],
    sections: ['navi'],
  },
  {
    key: 'marebito',
    nome: 'Marebito',
    maxPersonas: always(1),
    maxTypes: 3,
    uses: [
      {
        id: 'imersao',
        nome: 'Imersão Cognitiva',
        max: 1,
        reset: 'nivel',
        resumo: 'Copie uma magia ou Bônus de Habilidade que outro Usuário acabou de ganhar.',
      },
    ],
    pools: [],
    info: [
      {
        nome: 'Fome Irrefreável',
        resumo:
          'Consuma 1 Inibidor por dia. Sem ele por 24h, o limite do Banquete vira −1 e a Gula ativa.',
      },
    ],
    sections: ['banquete'],
  },
  {
    key: 'mirage',
    nome: 'Mirage Master',
    maxPersonas: always(1),
    maxTypes: 3,
    uses: [
      {
        id: 'reencarnacao',
        nome: 'Reencarnação',
        max: 1,
        reset: 'combate',
        resumo: 'Ao derrotar uma Sombra, +1 ponto numa Habilidade Social à escolha.',
      },
      {
        id: 'idolasphere',
        nome: 'Rede Idolasphere',
        max: 1,
        reset: 'dia',
        resumo:
          'Com a melhor recompensa de negociação, marque a Sombra como Contato (um favor futuro).',
      },
    ],
    pools: [],
    info: [
      {
        nome: 'Encore',
        resumo:
          '+1 Energia máxima a cada melhoria permanente de Habilidade de Combate (aplicado automaticamente).',
      },
      { nome: 'Maestria da Carnificina', resumo: 'Começa com um Feito de Especialização em arma.' },
    ],
    sections: ['realizacao'],
  },
];

/** Find the definition for a class name (book or table name). */
export function classDef(name: string): ClassDef | null {
  return CLASS_DEFS.find((c) => c.nome === name) ?? null;
}

export function usesMax(u: UsesDef, level: number): number {
  return typeof u.max === 'number' ? u.max : u.max(level);
}

// ---------------------------------------------------------------------------
// Class-specific tables
// ---------------------------------------------------------------------------

/** Tocha: Pluma Coalescente effects (each once). One at creation, one more at 5, 10, 15, 20. */
export const PLUMA_EFFECTS = [
  { key: 'combate', nome: '+1 em uma Habilidade de Combate', precisa: 'combate' as const },
  { key: 'pv', nome: '+10 PV' },
  { key: 'energia', nome: '+2 Energia' },
  { key: 'social', nome: '+4 em uma Habilidade Social', precisa: 'social' as const },
  { key: 'auto-kaja', nome: 'Auto-Rakukaja, Sukukaja ou Tarukaja' },
  { key: 'fortalecer', nome: 'Fortalecer <Elemento>' },
  { key: 'evadir', nome: 'Evadir <Elemento>' },
  { key: 'rd', nome: '+2 Redução de Dano' },
] as const;

export function plumaSlots(level: number): number {
  return 1 + [5, 10, 15, 20].filter((l) => level >= l).length;
}

/** Usuário Artificial: Berserk bonuses (each active at most once; each costs 10% of max PV). */
export const BERSERK_BONUSES = [
  { key: 'combate', nome: '+1 em duas Habilidades de Combate' },
  { key: 'aspecto', nome: '+1 no limite de Pontos de Aspecto' },
  { key: 'ataque', nome: 'Ataques básicos: +1 HDC e Margem Crítica +1' },
  { key: 'social', nome: '+1 Tier em uma Habilidade Social' },
  { key: 'afinidade', nome: '+1 de Afinidade a um Tipo (sem Fraqueza)' },
] as const;

/** Mirage Master: Realização (first time reaching each social Tier). Max times per Tier. */
export const REALIZACAO = [
  { tier: 1, nome: '+1 uso de uma magia Tier I ou II', vezes: null },
  { tier: 2, nome: '+1 PR a cada reset de PR', vezes: 2 },
  { tier: 3, nome: 'Um Feito à escolha', vezes: 2 },
  { tier: 4, nome: '+1 Nível da Mirage', vezes: 1 },
  { tier: 5, nome: '+1 Nível de Personagem', vezes: 1 },
] as const;

/** Navi spells (Legado da Assistente): one at creation, one more at Persona levels 5/10/15/20. */
export const NAVI_SPELLS = [
  'Makatora',
  'Regenerar',
  'Envigorar',
  'Caindo no Vazio',
  'Zero Set',
  'Hackear Posições',
  'Refrão da Idol',
  'Análise',
  'Oráculo',
] as const;

export function naviSpellSlots(personaLevel: number): number {
  return 1 + [5, 10, 15, 20].filter((l) => personaLevel >= l).length;
}

/** Navi: Pulso do Metaverso — the free Percepção spell grows with the Persona level. */
export function naviPercepcao(personaLevel: number): string {
  if (personaLevel >= 15) return 'Olhos de Prometeus';
  if (personaLevel >= 10) return 'Percepção Absoluta';
  if (personaLevel >= 5) return 'Percepção Poderosa';
  return 'Percepção';
}

/** Navi: Oráculo results by 1d100 (00–99). */
const ORACULO: { max: number; texto: string; bom: boolean | null }[] = [
  { max: 0, texto: 'Reduz o PV de todos os Usuários para 2.', bom: false },
  {
    max: 10,
    texto: 'Derrubado em qualquer número de alvos que você vê (ignora resistência a Status).',
    bom: true,
  },
  { max: 15, texto: 'Derrubado em todos os Usuários.', bom: false },
  {
    max: 30,
    texto: 'Todos os Usuários vão para o começo da fila de iniciativa (na próxima rodada).',
    bom: true,
  },
  {
    max: 35,
    texto: 'Remove todos os Buffs, Debuffs, Cargas e Status de todas as unidades.',
    bom: null,
  },
  {
    max: 50,
    texto:
      'Qualquer número de alvos sofre Tarundamon, Rakundamon e Sukundamon (−2 FOR/MAG/TEC/AGI, Fortificar −8, 3 rodadas).',
    bom: true,
  },
  {
    max: 55,
    texto:
      'Todos os inimigos ganham Tarukajamon, Rakukajamon e Sukukajamon (+2 FOR/MAG/TEC/AGI, Fortificar +8, 3 rodadas).',
    bom: false,
  },
  {
    max: 70,
    texto: 'Dano Onipotente (PNv × 10, sem esquiva) a qualquer número de alvos.',
    bom: true,
  },
  { max: 75, texto: 'Uma explosão de fagulhas coloridas (só visual).', bom: null },
  {
    max: 90,
    texto:
      'Inimigos ganham Fraqueza a Físico, Fogo, Gelo, Raio, Vento, Nuclear e PSY até o próximo turno deles.',
    bom: true,
  },
  {
    max: 98,
    texto: 'Todas as Sombras vão para o começo da fila de iniciativa (na próxima rodada).',
    bom: false,
  },
  {
    max: 99,
    texto: 'Cada Usuário recupera 100% do PV e até três magias (inclusive Reprimidas).',
    bom: true,
  },
];

export function oraculo(
  roll: number,
  personaLevel: number,
): { texto: string; bom: boolean | null } {
  const r = ORACULO.find((o) => roll <= o.max) ?? ORACULO[ORACULO.length - 1]!;
  return { ...r, texto: r.texto.replace('PNv × 10', `PNv × 10 = ${personaLevel * 10}`) };
}

/** Nahobino: Sabre da Calamidade damage text. HAB = FOR or MAG (higher). */
export function sabreDano(hab: number, level: number): string {
  return level >= 5 ? `${Math.max(0, hab)}d6 + ${hab}` : `${Math.max(0, hab)}d6`;
}

export const SABRE_TIPOS = [
  'Físico',
  'Fogo',
  'Gelo',
  'Raio',
  'Vento',
  'Luz',
  'Trevas',
  'Nuclear',
  'Psicocinese',
] as const;
