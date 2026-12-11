import { env } from '../../lib/env';
import type { SocialSkill } from './schema';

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
  return gameAssetUrl(`elements/${key}.png`);
}

/**
 * Equipment pictures of the compendium (weapons, accessories, items), uploaded the same way
 * (`game-assets/equipment/<key>.png`); the key comes with the entry. Armor has none.
 */
export function equipmentIconUrl(key: string): string | null {
  return /^[a-z0-9-]+$/.test(key) ? gameAssetUrl(`equipment/${key}.png`) : null;
}

/** Social skill badges, uploaded the same way (`game-assets/socials/<skill>.png`). */
export function socialIconUrl(key: SocialSkill): string | null {
  return gameAssetUrl(`socials/${key}.png`);
}

function gameAssetUrl(path: string): string | null {
  if (!env.supabaseUrl) return null;
  return `${env.supabaseUrl}/storage/v1/object/public/game-assets/${path}`;
}
