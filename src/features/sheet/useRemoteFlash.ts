import { useEffect, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import { prefersReducedMotion } from '../../ui/motion';
import { useSheetSelect } from './context';
import type { Path } from './path';
import { changedAt } from './remoteChange';

const FLASH_MS = 2200;

/**
 * True for a moment after someone else (usually the GM) changed one of these fields, so the
 * player sees what happened (§11.3 "Changed by someone else"). Never for the user's own edits.
 * With reduced motion the mark stays until `clear()` (call it on focus).
 */
export function useRemoteFlash(...paths: Path[]): { flash: boolean; clear: () => void } {
  const me = useAuth().profile?.id ?? null;
  const remote = useSheetSelect((s) => s.remote);
  const [seen, setSeen] = useState(remote?.seq ?? 0);
  const [lit, setLit] = useState(false);

  // A new remote change: light up if it was someone else's and touched one of our fields.
  if (remote && remote.seq !== seen) {
    setSeen(remote.seq);
    if (remote.by !== me && paths.some((p) => changedAt(remote, p))) setLit(true);
  }

  useEffect(() => {
    if (!lit || prefersReducedMotion()) return;
    const t = setTimeout(() => setLit(false), FLASH_MS);
    return () => clearTimeout(t);
  }, [lit, seen]);

  return { flash: lit, clear: () => setLit(false) };
}
