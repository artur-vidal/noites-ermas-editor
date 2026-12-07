/**
 * Public, build-time configuration. These values are embedded in the browser bundle,
 * so only PUBLIC keys may ever be read here (the Supabase publishable/anon key is public by
 * design; data is protected by Row Level Security). Secrets never use the VITE_ prefix.
 */
export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  // Supabase now calls it "publishable key"; the legacy "anon key" name is still accepted.
  supabaseKey: (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined,
};

export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabaseKey);
