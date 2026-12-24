import type { StatusDef } from '../../rules/statuses';
import { derive } from '../sheet/derived';
import { normalizeSheet } from '../sheet/schema';
import type { EnemySheet } from './combat';

/** What the enemy form needs from one of the GM's NPC sheets. */
export interface NpcEnemy {
  name: string;
  hp: number;
  agi: number;
  nivel: number;
  ficha: EnemySheet;
}

/**
 * An NPC sheet as a combat enemy. The sheet is a template: each copy in the fight starts at
 * full PV and keeps its own PV and conditions in the tracker; nothing goes back to the sheet.
 * The attributes are the sheet's totals (buffs, equipment and Persona included) and the
 * interactions and skills come from its active Persona (the first one when none is active).
 */
export function enemyFromNpcSheet(
  row: { id: string; name: string; data: unknown },
  statuses: StatusDef[],
): NpcEnemy {
  const sheet = normalizeSheet(row.data);
  const d = derive(sheet, statuses, { npc: true });
  const persona =
    (d.activePersonaIndex !== null ? sheet.personas[d.activePersonaIndex] : undefined) ??
    sheet.personas[0];
  const habilidades: EnemySheet['habilidades'] = [];
  if (persona?.habilidadeNatural.trim()) {
    habilidades.push({ nome: 'Habilidade natural', texto: persona.habilidadeNatural.trim() });
  }
  for (const m of persona?.magias ?? []) {
    if (!m.nome.trim()) continue;
    const texto = [m.tipo, m.alvo && `alvo: ${m.alvo}`, m.efeito]
      .map((x) => x.trim())
      .filter(Boolean)
      .join(' · ');
    habilidades.push({ nome: m.nome.trim(), texto });
  }
  return {
    name: sheet.ficha.identidade.personagem.trim() || row.name,
    hp: d.pvMax,
    agi: d.attr.AGI.total,
    nivel: d.level,
    ficha: {
      tipos: persona?.tipos.filter(Boolean) ?? [],
      resistencias: Object.fromEntries(
        Object.entries(persona?.resistencias ?? {}).filter(([, v]) => v),
      ),
      atributos: Object.fromEntries(Object.entries(d.attr).map(([k, a]) => [k, a.total])) as Record<
        string,
        number
      >,
      habilidades,
      fichaNpc: row.id,
    },
  };
}
