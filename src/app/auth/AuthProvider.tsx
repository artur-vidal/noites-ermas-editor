import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { usernameToEmail } from '../../lib/username';
import { setSignedUrlOwner } from '../../lib/signedUrls';
import { setTheme, storedTheme, isTheme } from '../../ui/theme';
import { AuthContext, type AuthState, type Preferences, type Profile } from './context';

async function fetchProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from('profiles')
    .select('id, username, display_name, role')
    .eq('id', userId)
    .single();
  return (data as Profile | null) ?? null;
}

/**
 * Preferences live in their own query, so a server without the columns yet (before the
 * migration runs) still loads the profile; preferences are then just null.
 */
async function fetchPreferences(userId: string): Promise<Preferences | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('theme, sidebar_collapsed')
    .eq('id', userId)
    .single();
  if (error || !data) return null;
  const row = data as { theme: unknown; sidebar_collapsed: unknown };
  return {
    theme: isTheme(row.theme) ? row.theme : null,
    sidebarCollapsed: row.sidebar_collapsed === true,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(Boolean(supabase));
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [preferences, setPreferences] = useState<Preferences | null>(null);

  useEffect(() => {
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      // Image URLs saved in this browser belong to one account.
      setSignedUrlOwner(next?.user.id ?? null);
      setSession(next);
      if (!next) {
        setProfile(null);
        setPreferences(null);
        setLoading(false);
        return;
      }
      // Don't await Supabase calls inside this callback (it can deadlock the auth lock).
      setTimeout(() => {
        void fetchProfile(next.user.id).then((p) => {
          setProfile(p);
          setLoading(false);
        });
        void fetchPreferences(next.user.id).then((prefs) => {
          setPreferences(prefs);
          // The account's theme wins over this browser's; cache it for the next first paint.
          if (prefs?.theme && prefs.theme !== storedTheme()) setTheme(prefs.theme);
        });
      }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    if (!supabase) return 'Servidor não configurado';
    const { error } = await supabase.auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    });
    if (!error) return null;
    return /invalid/i.test(error.message) ? 'Usuário ou senha incorretos' : error.message;
  }, []);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
  }, []);

  const savePreferences = useCallback<AuthState['savePreferences']>(async (changes) => {
    if (!supabase) return 'Servidor não configurado';
    const { error } = await supabase.rpc('set_my_preferences', {
      p_theme: changes.theme ?? null,
      p_sidebar_collapsed: changes.sidebarCollapsed ?? null,
    });
    if (error) {
      return /set_my_preferences|function|schema cache/i.test(error.message)
        ? 'O servidor ainda não guarda essa preferência; ela vale só neste navegador por enquanto.'
        : error.message;
    }
    setPreferences((p) => ({
      theme: changes.theme ?? p?.theme ?? null,
      sidebarCollapsed: changes.sidebarCollapsed ?? p?.sidebarCollapsed ?? false,
    }));
    return null;
  }, []);

  const value = useMemo<AuthState>(
    () => ({ loading, session, profile, signIn, signOut, preferences, savePreferences }),
    [loading, session, profile, signIn, signOut, preferences, savePreferences],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
