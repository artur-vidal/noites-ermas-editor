import { createContext, useContext, useEffect } from 'react';

export interface PartyRow {
  id: string;
  name: string;
  owner_id: string;
  data: unknown;
  version: number;
  updated_at: string;
}

export interface PartyProfile {
  id: string;
  username: string;
  display_name: string;
}

export interface PartyState {
  rows: PartyRow[] | null;
  profiles: Record<string, PartyProfile>;
  error: string | null;
}

export interface PartyValue extends PartyState {
  /** Starts loading and following the party (once per session; later calls do nothing). */
  start: () => void;
}

export const PartyContext = createContext<PartyValue | null>(null);

/**
 * All characters (the GM sees every row via RLS) plus their owners, kept live. One copy for
 * the whole session: it is loaded the first time a GM page asks for it and then followed by
 * small live messages, so moving between Grupo, Combate, Ações and Backup costs nothing.
 */
export function useParty(): PartyState {
  const ctx = useContext(PartyContext);
  if (!ctx) throw new Error('useParty must be used inside <PartyProvider>');
  const { start } = ctx;
  useEffect(start, [start]);
  return ctx;
}
