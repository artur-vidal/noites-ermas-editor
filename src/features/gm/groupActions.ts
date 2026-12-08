import type { StatusDef } from '../../rules/statuses';
import type { Derived } from '../sheet/derived';
import { newBuff, newStatus, type Sheet } from '../sheet/schema';
import type { Patch } from '../sheet/sync';

/** Random integer 1..sides. Injectable for tests. */
export type Roller = (sides: number) => number;
export const randomRoller: Roller = (sides) => 1 + Math.floor(Math.random() * sides);

function roll(n: number, sides: number, r: Roller): { total: number; dice: number[] } {
  const dice = Array.from({ length: Math.max(0, n) }, () => r(sides));
  return { total: dice.reduce((a, b) => a + b, 0), dice };
}

export interface ActionResult {
  patches: Patch[];
  /** Short description for the GM's log ("PV +9 (3d6: 2,3,4)"). */
  summary: string;
}

const num = (v: number | null | undefined, fallback = 0) => (typeof v === 'number' ? v : fallback);

export function giveExp(sheet: Sheet, amount: number): ActionResult {
  const exp = num(sheet.informacoes.progresso.exp) + amount;
  return {
    patches: [{ path: ['informacoes', 'progresso', 'exp'], value: exp }],
    summary: `EXP ${amount >= 0 ? '+' : ''}${amount} → ${exp}`,
  };
}

export function givePr(sheet: Sheet, amount: number): ActionResult {
  const pr = num(sheet.informacoes.progresso.pr) + amount;
  return {
    patches: [{ path: ['informacoes', 'progresso', 'pr'], value: pr }],
    summary: `PR ${amount >= 0 ? '+' : ''}${amount} → ${pr}`,
  };
}

/** Descanso curto: +VITd6 PV and +1d6 Energia, capped at the maximums. */
export function shortRest(sheet: Sheet, d: Derived, r: Roller = randomRoller): ActionResult {
  const v = sheet.ficha.vitais;
  const pv = roll(Math.max(0, d.attr.VIT.total), 6, r);
  const en = roll(1, 6, r);
  const pvNow = Math.min(d.pvMax, num(v.pvAtual, d.pvMax) + pv.total);
  const enNow = Math.min(d.energiaMax, num(v.energiaAtual, d.energiaMax) + en.total);
  return {
    patches: [
      { path: ['ficha', 'vitais', 'pvAtual'], value: pvNow },
      { path: ['ficha', 'vitais', 'energiaAtual'], value: enNow },
    ],
    summary: `PV +${pv.total} (${pv.dice.length}d6: ${pv.dice.join(', ') || '—'}) → ${pvNow}; Energia +${en.total} → ${enNow}`,
  };
}

/** Descanso longo: PV full, Energia +max (capped), every spell back to its max uses. */
export function longRest(sheet: Sheet, d: Derived): ActionResult {
  const v = sheet.ficha.vitais;
  const enNow = Math.min(d.energiaMax, num(v.energiaAtual, d.energiaMax) + d.energiaMax);
  const patches: Patch[] = [
    { path: ['ficha', 'vitais', 'pvAtual'], value: d.pvMax },
    { path: ['ficha', 'vitais', 'energiaAtual'], value: enNow },
  ];
  let spells = 0;
  sheet.personas.forEach((p, i) =>
    p.magias.forEach((m, j) => {
      if (m.usosMax !== null && m.usosAtual !== m.usosMax) {
        patches.push({
          path: ['personas', String(i), 'magias', String(j), 'usosAtual'],
          value: m.usosMax,
        });
        spells++;
      }
    }),
  );
  sheet.ficha.classe.sombra.magias.forEach((m, j) => {
    if (m.usosMax !== null && m.usosAtual !== m.usosMax) {
      patches.push({
        path: ['ficha', 'classe', 'sombra', 'magias', String(j), 'usosAtual'],
        value: m.usosMax,
      });
      spells++;
    }
  });
  return { patches, summary: `PV ${d.pvMax}, Energia ${enNow}, ${spells} magia(s) recuperada(s)` };
}

export function applyBuff(
  sheet: Sheet,
  alvo: string,
  valor: number,
  nome: string,
  rodadas: number | null,
): ActionResult {
  const buff = { ...newBuff(alvo, valor, nome), duracao: rodadas };
  return {
    patches: [{ path: ['ficha', 'buffs'], value: [...sheet.ficha.buffs, buff] }],
    summary: `Buff ${nome || alvo} ${valor >= 0 ? '+' : ''}${valor}${rodadas ? ` (${rodadas} rod.)` : ''}`,
  };
}

export function applyStatus(sheet: Sheet, def: StatusDef, rodadas: number | null): ActionResult {
  const st = { ...newStatus(def.key, def.nome), rodadas };
  return {
    patches: [{ path: ['ficha', 'status'], value: [...sheet.ficha.status, st] }],
    summary: `Condição ${def.nome}${rodadas ? ` (${rodadas} rod.)` : ''}`,
  };
}
