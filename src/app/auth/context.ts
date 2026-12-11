import { createContext, useContext } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Theme } from '../../ui/theme';

export type Role = 'gm' | 'player';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  role: Role;
}

/** Interface preferences saved on the account (Minha conta). */
export interface Preferences {
  /** null = never chosen (the app uses Noite). */
  theme: Theme | null;
  sidebarCollapsed: boolean;
}

export interface AuthState {
  /** True until the stored session (if any) has been restored. */
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  signIn: (username: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  /** null until loaded, or when the server doesn't have them yet. */
  preferences: Preferences | null;
  /** Saves some preferences on the account; returns an error message or null. */
  savePreferences: (changes: Partial<Preferences>) => Promise<string | null>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
