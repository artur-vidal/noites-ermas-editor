// GM-only account management. Runs on Supabase Edge Functions (Deno).
//
// The service-role key is injected by Supabase as an environment variable at runtime.
// It never leaves this function and is never stored in the repo.
//
// Actions (POST JSON):
//   { action: 'create', username, displayName, password }
//   { action: 'reset_password', userId, password }
//   { action: 'delete', userId }
//   { action: 'list' }  → profiles + last sign-in

import { createClient } from 'npm:@supabase/supabase-js@2';

const EMAIL_DOMAIN = 'noites-ermas.local';
const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{1,30}[a-z0-9]$/;
const MIN_PASSWORD = 8;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function fail(message: string, status = 400): Response {
  return json({ error: message }, status);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Método não permitido', 405);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey =
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  if (!url || !serviceKey) return fail('Função sem configuração do servidor', 500);

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // --- Who is calling? Must be a logged-in GM. ---
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return fail('Não autenticado', 401);
  const { data: caller, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !caller.user) return fail('Sessão inválida', 401);

  const { data: callerProfile } = await admin
    .from('profiles')
    .select('role')
    .eq('id', caller.user.id)
    .single();
  if (callerProfile?.role !== 'gm') return fail('Apenas o mestre pode fazer isso', 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail('JSON inválido');
  }

  const str = (key: string) => (typeof body[key] === 'string' ? (body[key] as string) : '');

  switch (body.action) {
    case 'list': {
      const { data: profiles, error } = await admin
        .from('profiles')
        .select('id, username, display_name, role, created_at')
        .order('created_at');
      if (error) return fail(error.message, 500);
      const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
      const lastSignIn = new Map(users?.users.map((u) => [u.id, u.last_sign_in_at ?? null]));
      return json({
        users: profiles.map((p) => ({ ...p, last_sign_in_at: lastSignIn.get(p.id) ?? null })),
      });
    }

    case 'create': {
      const username = str('username').trim().toLowerCase();
      const displayName = str('displayName').trim().slice(0, 60);
      const password = str('password');
      if (!USERNAME_RE.test(username)) {
        return fail('Usuário inválido: use 3–32 letras minúsculas, números, ".", "_" ou "-"');
      }
      if (password.length < MIN_PASSWORD) {
        return fail(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres`);
      }
      const { data, error } = await admin.auth.admin.createUser({
        email: `${username}@${EMAIL_DOMAIN}`,
        password,
        email_confirm: true,
        user_metadata: { username, display_name: displayName },
      });
      if (error) {
        const taken = /already|exists|registered/i.test(error.message);
        return fail(taken ? 'Esse usuário já existe' : error.message, taken ? 409 : 500);
      }
      // Every new player starts with one empty character sheet.
      const { error: charError } = await admin
        .from('characters')
        .insert({ owner_id: data.user.id, name: displayName || 'Novo personagem' });
      if (charError) return fail(charError.message, 500);
      return json({ id: data.user.id, username }, 201);
    }

    case 'reset_password': {
      const userId = str('userId');
      const password = str('password');
      if (!userId) return fail('userId obrigatório');
      if (password.length < MIN_PASSWORD) {
        return fail(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres`);
      }
      const { error } = await admin.auth.admin.updateUserById(userId, { password });
      if (error) return fail(error.message, 500);
      return json({ ok: true });
    }

    case 'delete': {
      const userId = str('userId');
      if (!userId) return fail('userId obrigatório');
      if (userId === caller.user.id) return fail('Você não pode apagar a própria conta');
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) return fail(error.message, 500);
      return json({ ok: true });
    }

    default:
      return fail('Ação desconhecida');
  }
});
