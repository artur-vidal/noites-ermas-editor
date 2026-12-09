import { env } from '../../lib/env';

/**
 * Element icons live in the public `game-assets` Supabase bucket (uploaded from private/ with
 * `npm run assets:upload`; they are not in the repository). Keys match the uploaded file names.
 */
export type ElementIconKey =
  | 'physical'
  | 'gun'
  | 'fire'
  | 'ice'
  | 'electric'
  | 'wind'
  | 'psy'
  | 'nuclear'
  | 'bless'
  | 'curse'
  | 'almighty'
  | 'ailment'
  | 'healing'
  | 'assist'
  | 'passive'
  | 'intel';

/** Persona Types (by name) → icon. Types without an icon show their name only. */
export const TYPE_ICONS: Record<string, ElementIconKey> = {
  Físico: 'physical',
  Arma: 'gun',
  Fogo: 'fire',
  Gelo: 'ice',
  Vento: 'wind',
  Raio: 'electric',
  Nuclear: 'nuclear',
  Psicocinese: 'psy',
  Luz: 'bless',
  Trevas: 'curse',
  Onipotente: 'almighty',
  Buff: 'assist',
  Debuff: 'assist',
  Cura: 'healing',
  Status: 'ailment',
  Intel: 'intel',
  Passiva: 'passive',
};

/** Resistance keys (schema RESISTANCE_KEYS) → icon. */
export const RESISTANCE_ICONS: Record<string, ElementIconKey> = {
  fogo: 'fire',
  fisico: 'physical',
  arma: 'gun',
  gelo: 'ice',
  eletrico: 'electric',
  vento: 'wind',
  psiquico: 'psy',
  nuclear: 'nuclear',
  luz: 'bless',
  trevas: 'curse',
  status: 'ailment',
  intel: 'intel',
};

export function elementIconUrl(key: ElementIconKey): string | null {
  if (!env.supabaseUrl) return null;
  return `${env.supabaseUrl}/storage/v1/object/public/game-assets/elements/${key}.png`;
}
