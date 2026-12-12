import { BIO_SECTIONS, COMBAT_ATTRS, RESISTANCE_KEYS, SOCIAL_SKILLS } from '../sheet/schema';

/** Friendly names for sheet keys, used to describe edit-history entries. */
const NAMES: Record<string, string> = {
  ficha: 'Ficha',
  informacoes: 'Informações',
  personas: 'Persona',
  identidade: '',
  personagem: 'Nome do personagem',
  jogador: 'Jogador',
  classe: 'Classe',
  arcana: 'Arcano',
  nivel: 'Nível',
  retrato: 'Retrato',
  combate: '',
  base: 'base',
  equipamento: 'Equipamento',
  arma: 'Arma',
  armadura: 'Armadura',
  acessorio: 'Acessório',
  dano: 'dano',
  alcance: 'alcance',
  efeito: 'efeito',
  reducao: 'redução',
  vitais: '',
  pvAtual: 'PV atual',
  pvMax: 'PV máximo',
  energiaAtual: 'Energia atual',
  energiaMax: 'Energia máxima',
  reducaoDano: 'Redução de dano',
  cargasSorte: 'Cargas de Sorte',
  marcadores: 'Marcadores (Portas da Morte)',
  condicoes: 'Notas de combate',
  social: '',
  pontos: 'pontos',
  adicionais: 'pontos adicionais',
  titulo: 'título',
  personaAtiva: 'Persona ativa',
  nivelVisto: 'Aviso de nível visto',
  buffs: 'Buffs',
  status: 'Condições',
  progresso: '',
  exp: 'EXP',
  pr: 'PR',
  prPorBloco: 'PR por bloco',
  trabalho: 'Trabalho',
  pericia: 'Perícia do trabalho',
  blocos: 'Blocos trabalhados',
  talentos: 'Talento',
  talentosExtras: 'Talento extra',
  inventario: '',
  itens: 'Inventário',
  qtd: 'quantidade',
  notas: 'Notas',
  armaSecundaria: 'Arma secundária',
  equipamentoDiverso: 'Equipamento diverso',
  vinculos: '',
  relacionamento: 'Relacionamento',
  fama: 'Fama',
  aliados: 'Aliados',
  rivais: 'Rivais',
  biografia: 'Biografia',
  nome: 'nome',
  arte: 'arte',
  pm: 'PM',
  conviccao: 'Convicção',
  tipos: 'Tipos',
  habilidadeNatural: 'Habilidade Natural',
  resistencias: 'Resistência',
  bonusCombate: 'Bônus de combate',
  bonusSocial: 'Bônus social',
  magias: 'Magia',
  usosAtual: 'usos',
  usosMax: 'usos máx.',
  grau: 'grau',
  inicial: 'Inicial',
  usos: 'Uso de poder',
  reservas: 'Reserva',
};

for (const a of COMBAT_ATTRS) NAMES[a.key] = a.label;
for (const s of SOCIAL_SKILLS) NAMES[s.key] = s.label;
/** Resistance keys clash with other keys ("status"), so they're looked up only under "resistencias". */
const RES_NAMES: Record<string, string> = Object.fromEntries(
  RESISTANCE_KEYS.map((r) => [r.key, r.label]),
);
for (const sec of BIO_SECTIONS) for (const [k, label] of sec.fields) NAMES[k] = label;

/** ["ficha","vitais","pvAtual"] → "PV atual"; ["personas","0","magias","1","nome"] → "Persona 1 › Magia 2 › nome". */
export function pathLabel(path: readonly string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const key = path[i]!;
    if (/^\d+$/.test(key)) {
      // Index after a list name: "Magia" + "1" → "Magia 2".
      const prev = parts.pop();
      parts.push(prev ? `${prev} ${Number(key) + 1}` : `#${Number(key) + 1}`);
      continue;
    }
    const underRes = path[i - 1] === 'resistencias';
    const name = underRes && key in RES_NAMES ? RES_NAMES[key]! : key in NAMES ? NAMES[key]! : key;
    if (name) parts.push(name);
  }
  // Drop the "Ficha"/"Informações" section prefix when something more specific follows.
  if (parts.length > 1 && (parts[0] === 'Ficha' || parts[0] === 'Informações')) parts.shift();
  return parts.join(' › ') || path.join('.');
}

/** Short readable value for the history list. */
export function valueLabel(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return v.length > 80 ? `${v.slice(0, 80)}…` : v;
  if (Array.isArray(v)) return `${v.length} item(ns)`;
  return '{…}';
}
