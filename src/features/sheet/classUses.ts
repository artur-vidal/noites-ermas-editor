import { CLASS_DEFS, classDef, usesMax, type ResetKind, type UsesDef } from '../../rules/classes';
import type { Derived } from './derived';
import type { Patch } from './sync';
import type { Sheet } from './schema';

/** Uses already spent, honoring "por nível" (spent at an older level → back to 0). */
export function usesSpent(sheet: Sheet, def: UsesDef, level: number): number {
  const stored = sheet.ficha.classe.usos[def.id];
  if (!stored) return 0;
  if (def.reset === 'nivel' && stored.nivel !== level) return 0;
  return stored.usados;
}

export function usesLeft(sheet: Sheet, def: UsesDef, level: number): number {
  return Math.max(0, usesMax(def, level) - usesSpent(sheet, def, level));
}

/** Patch that spends (delta = 1) or gives back (delta = −1) one use. */
export function spendUsePatch(sheet: Sheet, def: UsesDef, level: number, delta: 1 | -1): Patch {
  const max = usesMax(def, level);
  const spent = Math.min(max, Math.max(0, usesSpent(sheet, def, level) + delta));
  return { path: ['ficha', 'classe', 'usos', def.id], value: { usados: spent, nivel: level } };
}

export type ResetEvent = 'dia' | 'combate';

/** Which reset kinds an event clears. A new day also ends any combat. */
const CLEARS: Record<ResetEvent, ResetKind[]> = {
  dia: ['dia', 'combate'],
  combate: ['combate'],
};

/**
 * Patches the GM's "Novo dia" / "Fim de combate" apply to a sheet:
 * restore limited uses, empty pools that expire, refill Luck Charges on a new day.
 */
export function resetPatches(sheet: Sheet, event: ResetEvent, d: Derived): Patch[] {
  const patches: Patch[] = [];
  const clears = CLEARS[event];
  const def = classDef(sheet.ficha.identidade.classe);
  const cs = sheet.ficha.classe;

  // Uses: any stored counter whose definition resets with this event (also for a class the
  // character no longer has, so stale counters don't linger).
  for (const cls of CLASS_DEFS) {
    for (const u of cls.uses) {
      if (clears.includes(u.reset) && (cs.usos[u.id]?.usados ?? 0) > 0) {
        patches.push({
          path: ['ficha', 'classe', 'usos', u.id],
          value: { usados: 0, nivel: null },
        });
      }
    }
    for (const pool of cls.pools) {
      if (clears.includes(pool.reset) && (cs.reservas[pool.id] ?? 0) !== 0) {
        patches.push({ path: ['ficha', 'classe', 'reservas', pool.id], value: 0 });
      }
    }
  }

  if (event === 'dia') {
    // Luck Charges: at the start of each day, equal to SOR.
    patches.push({
      path: ['ficha', 'vitais', 'cargasSorte'],
      value: Math.max(0, d.attr.SOR.total),
    });
    if (def?.key === 'marebito' && cs.inibidorHoje) {
      patches.push({ path: ['ficha', 'classe', 'inibidorHoje'], value: false });
    }
  }
  return patches;
}
