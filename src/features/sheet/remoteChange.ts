import { getAt, type Path } from './path';
import type { RemoteChange } from './sync';

/** Did this remote change alter the value at `path` (deep compare)? */
export function changedAt(change: RemoteChange, path: Path): boolean {
  return JSON.stringify(getAt(change.before, path)) !== JSON.stringify(getAt(change.after, path));
}
