import { outcomeOf, type RollRow } from '../../rules/dice';
import type { ToastTone } from '../../ui';

/** Toast tone for a roll: a critical glows, a lost Death's Door marker is blood. */
export function rollToastTone(row: RollRow): ToastTone {
  const o = outcomeOf(row);
  if (o?.kind === 'crit' && o.ok) return 'glow';
  if (o?.kind === 'death' && !o.ok) return 'blood';
  return 'default';
}
