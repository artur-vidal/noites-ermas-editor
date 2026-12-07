import { supabase } from '../../lib/supabase';
import type { Role } from '../../app/auth/context';

export interface ManagedUser {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  created_at: string;
  last_sign_in_at: string | null;
}

type AdminRequest =
  | { action: 'list' }
  | { action: 'create'; username: string; displayName: string; password: string }
  | { action: 'reset_password'; userId: string; password: string }
  | { action: 'delete'; userId: string };

/** Calls the GM-only `admin-users` Edge Function. Throws with a readable message on failure. */
async function call<T>(body: AdminRequest): Promise<T> {
  if (!supabase) throw new Error('Servidor não configurado');
  const { data, error } = await supabase.functions.invoke<T>('admin-users', { body });
  if (error) {
    // Prefer the function's own { error } message over the generic HTTP one.
    const context = (error as { context?: Response }).context;
    const message = await context
      ?.json()
      .then((b: { error?: string }) => b.error)
      .catch(() => undefined);
    throw new Error(message ?? error.message);
  }
  return data as T;
}

export const adminApi = {
  list: () => call<{ users: ManagedUser[] }>({ action: 'list' }).then((r) => r.users),
  create: (username: string, displayName: string, password: string) =>
    call<{ id: string }>({ action: 'create', username, displayName, password }),
  resetPassword: (userId: string, password: string) =>
    call<{ ok: true }>({ action: 'reset_password', userId, password }),
  remove: (userId: string) => call<{ ok: true }>({ action: 'delete', userId }),
};
