/**
 * Persona rules (Livro Base, Parte III–IV): creation limits and level-up bonuses.
 * Pure functions; the UI shows the results as warnings (never blocking).
 */

/** Persona Type → resistance key, for "Fraco in a Type the Persona has". */
export const TYPE_TO_RESISTANCE: Record<string, string> = {
  Físico: 'fisico',
  Fogo: 'fogo',
  Gelo: 'gelo',
  Raio: 'eletrico',
  Vento: 'vento',
  Psicocinese: 'psiquico',
  Nuclear: 'nuclear',
  Luz: 'luz',
  Trevas: 'trevas',
  Status: 'status',
  Intel: 'intel',
};

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5 };

/** "III", "3", "Tier 3", "Grau II" → 3 / 2. Null if it can't tell. */
export function parseTier(grau: string): number | null {
  const t = grau.trim().toUpperCase();
  const digits = t.match(/\d+/);
  if (digits) return Number(digits[0]);
  const roman = t.match(/\b(I{1,3}|IV|V)\b/);
  return roman ? (ROMAN[roman[1]!] ?? null) : null;
}

export function maxTypes(className: string): number {
  return className.startsWith('Emergente') ? 4 : 3;
}

/** Levels (from 3) where the Persona gets an extra bonus: every three levels. */
export function isBonusLevel(level: number): boolean {
  return level >= 3 && level % 3 === 0;
}

export const PERSONA_LEVEL_BONUSES = [
  'Adquirir ou melhorar magias',
  '+1 uso em uma magia do deck',
  '+1 em uma Habilidade de Combate (enquanto ativa)',
  '+4 em uma Habilidade Social (enquanto ativa)',
  'Copiar uma magia de Grau III ou menor para uma Carta de Magia',
] as const;

/**
 * Skill bonus restriction: no single skill can have a larger bonus than the number of skills
 * that have a bonus (applies to combat and social separately; social bonuses come in +4 steps).
 */
export function bonusRestrictionViolations(
  bonuses: Record<string, number | null>,
  step = 1,
): string[] {
  const given = Object.entries(bonuses).filter(([, v]) => typeof v === 'number' && v > 0) as [
    string,
    number,
  ][];
  const count = given.length;
  return given.filter(([, v]) => Math.ceil(v / step) > count).map(([k]) => k);
}

export interface PersonaLike {
  tipos: string[];
  resistencias: Record<string, string>;
  bonusCombate: Record<string, number | null>;
  bonusSocial: Record<string, number | null>;
}

export function personaWarnings(p: PersonaLike, className: string): string[] {
  const out: string[] = [];
  const limit = maxTypes(className);
  if (p.tipos.length > limit) {
    out.push(
      `${p.tipos.length} Tipos: o limite é ${limit}${limit === 3 ? ' (4 para Emergentes)' : ''}.`,
    );
  }
  for (const t of p.tipos) {
    const res = TYPE_TO_RESISTANCE[t];
    if (res && p.resistencias[res] === 'Fraco') {
      out.push(`Fraco em ${t}, que é um Tipo desta Persona (a fraqueza deve ser em outro Tipo).`);
    }
  }
  const combat = bonusRestrictionViolations(p.bonusCombate);
  if (combat.length) {
    out.push(
      `Bônus de combate em ${combat.join(', ')} maior que o número de habilidades com bônus.`,
    );
  }
  const social = bonusRestrictionViolations(p.bonusSocial, 4);
  if (social.length) {
    out.push(`Bônus social em ${social.join(', ')} acima do permitido pela restrição de bônus.`);
  }
  return out;
}
