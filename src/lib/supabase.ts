import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';

/** `null` until the project is configured (see docs/SETUP.md), so the app still builds and runs. */
export const supabase: SupabaseClient | null =
  env.supabaseUrl && env.supabaseAnonKey
    ? createClient(env.supabaseUrl, env.supabaseAnonKey)
    : null;
