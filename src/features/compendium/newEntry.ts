import type { CompendiumKind } from './compendium';

/** "Nova magia", "Nova arma"… for each tab. */
export const NEW_LABEL: Record<CompendiumKind, string> = {
  magia: 'Nova magia',
  arma: 'Nova arma',
  armadura: 'Nova armadura',
  acessorio: 'Novo acessório',
  item: 'Novo item',
  persona: 'Nova Persona ou Sombra',
};

export const SPELL_TYPES = [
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
  'Cura',
  'Buff',
  'Debuff',
  'Status',
  'Intel',
  'Defesa',
  'Miscelânea',
  'Água',
  'Terra',
];
export const TIERS = ['I', 'II', 'III', 'V', 'VI'];
