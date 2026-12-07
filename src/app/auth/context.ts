import { createContext, useContext } from 'react';
import type { Session } from '@supabase/supabase-js';

export type Role = 'gm' | 'player';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  role: Role;
}

export interface AuthState {
  /** True until the stored session (if any) has been restored. */
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  signIn: (username: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
