import { createContext, useContext } from 'react';

export interface PresenceInfo {
  userId: string;
  username: string;
  /** Current page, e.g. "/ficha/<id>/combate". */
  path: string;
}

/** Who is online right now, keyed by user id. */
export const PresenceContext = createContext<Record<string, PresenceInfo>>({});

export function useOnline(): Record<string, PresenceInfo> {
  return useContext(PresenceContext);
}

const TAB_NAMES: Record<string, string> = {
  ficha: 'Ficha',
  combate: 'Combate',
  classe: 'Classe',
  informacoes: 'Informações',
  persona: 'Persona',
};

/** "/ficha/<id>/combate" → "Combate"; other pages → their first segment. */
export function describePath(path: string): string {
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'ficha') return TAB_NAMES[parts[2] ?? 'ficha'] ?? 'Ficha';
  if (parts[0] === 'mestre') return 'Painel do mestre';
  if (parts[0] === 'conta') return 'Minha conta';
  return 'Início';
}
