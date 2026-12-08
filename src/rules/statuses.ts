/**
 * Status afflictions (Livro Base, Parte VII) as data. Numeric effects are applied to the sheet
 * automatically; everything else is shown as a reminder. The GM can add table-specific ones
 * (same shape) through the editable lists.
 */

export type DieStep = -2 | -1 | 0 | 1 | 2;

export interface StatusEffects {
  /** Added to combat attributes. */
  attr?: Partial<Record<'FOR' | 'TEC' | 'VIT' | 'MAG' | 'AGI' | 'SOR', number>>;
  /** Hit dice: change in number of dice / die category (HDC; d6 → d4 is −1). */
  acertoQtd?: number;
  acertoDado?: number;
  /** Dodge dice: number of dice / die category (DDC). */
  esquivaQtd?: number;
  esquivaDado?: number;
  /** Cannot roll dodge at all (attacks hit automatically). */
  semEsquiva?: boolean;
  /** Movement multiplier (Lento: 0.5). */
  movimentoMult?: number;
  /** % of max PV lost as damage each turn (Veneno: 20). */
  danoPorTurnoPct?: number;
}

export interface StatusDef {
  key: string;
  nome: string;
  categoria: 'Mental' | 'Nervoso' | 'Misto' | 'Outro';
  /** Chance to recover at the end of the turn, in %; null = recovers automatically. */
  recuperacao: number | null;
  /** Short reminder of what the numbers don't cover. */
  resumo: string;
  efeitos: StatusEffects;
}

export const BOOK_STATUSES: StatusDef[] = [
  {
    key: 'charme',
    nome: 'Charme',
    categoria: 'Mental',
    recuperacao: 33,
    resumo: 'Sob controle do Narrador.',
    efeitos: {},
  },
  {
    key: 'panico',
    nome: 'Pânico',
    categoria: 'Mental',
    recuperacao: 33,
    resumo: 'Não pode usar a Persona.',
    efeitos: {},
  },
  {
    key: 'medo',
    nome: 'Medo',
    categoria: 'Mental',
    recuperacao: 33,
    resumo:
      'Dado de esquiva −1 categoria. Ao falhar a recuperação, perde 1 uso de magia ou 1 Energia.',
    efeitos: { esquivaDado: -1 },
  },
  {
    key: 'furia',
    nome: 'Fúria',
    categoria: 'Mental',
    recuperacao: 33,
    resumo:
      'Dano físico causado e recebido +50%. Dado de acerto −1 categoria. Pode recusar a recuperação.',
    efeitos: { acertoDado: -1 },
  },
  {
    key: 'atordoado',
    nome: 'Atordoado',
    categoria: 'Nervoso',
    recuperacao: 33,
    resumo: 'Dado de esquiva −1 categoria. Sem ações Livres, Rápidas e de Interromper.',
    efeitos: { esquivaDado: -1 },
  },
  {
    key: 'choque',
    nome: 'Choque',
    categoria: 'Nervoso',
    recuperacao: null,
    resumo:
      'Ataques recebidos acertam automaticamente; Margem de Crítico +1 contra você. Termina no fim do seu turno.',
    efeitos: { semEsquiva: true },
  },
  {
    key: 'lento',
    nome: 'Lento',
    categoria: 'Nervoso',
    recuperacao: 33,
    resumo: 'Movimento pela metade e dado de acerto −1 categoria (HDC −1).',
    efeitos: { movimentoMult: 0.5, acertoDado: -1 },
  },
  {
    key: 'veneno',
    nome: 'Veneno',
    categoria: 'Misto',
    recuperacao: 33,
    resumo: 'Perde 20% do PV máximo por turno.',
    efeitos: { danoPorTurnoPct: 20 },
  },
  {
    key: 'derrubado',
    nome: 'Derrubado',
    categoria: 'Misto',
    recuperacao: null,
    resumo:
      'Dado de esquiva −3 categorias (DDC −3). Recupera no fim do seu turno; um aliado adjacente pode levantar você.',
    efeitos: { esquivaDado: -3 },
  },
];

export const DICE = ['d2', 'd4', 'd6', 'd8', 'd10', 'd12'] as const;

/** Shift a die by `steps` categories (d6 −1 → d4), clamped to d2…d12. */
export function shiftDie(die: string, steps: number): string {
  const i = DICE.indexOf(die as (typeof DICE)[number]);
  if (i < 0) return die;
  return DICE[Math.max(0, Math.min(DICE.length - 1, i + steps))]!;
}
