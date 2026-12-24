/**
 * Seeds the local stack with a GM and a player for the e2e tests.
 * Uses the local secret key (from `supabase status`) — never the real project's.
 */
export const E2E_USERS = {
  gm: { username: 'e2e-mestre', password: 'senha-e2e-mestre' },
  player: { username: 'e2e-ana', password: 'senha-e2e-ana' },
  /** A second player without a sheet (e.g. to check what she must NOT receive). */
  player2: { username: 'e2e-bia', password: 'senha-e2e-bia' },
};

export default async function globalSetup() {
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  if (!url.includes('127.0.0.1') && !url.includes('localhost')) {
    throw new Error(`Refusing to seed a non-local Supabase: ${url}`);
  }
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  // Remove leftovers from previous runs (cascades to profiles and characters).
  const list = await fetch(`${url}/auth/v1/admin/users?per_page=1000`, { headers });
  const { users } = (await list.json()) as { users: { id: string; email: string }[] };
  for (const u of users.filter((u) => u.email.startsWith('e2e-'))) {
    await fetch(`${url}/auth/v1/admin/users/${u.id}`, { method: 'DELETE', headers });
  }

  const ids: Record<string, string> = {};
  for (const [role, { username, password }] of Object.entries(E2E_USERS)) {
    const res = await fetch(`${url}/auth/v1/admin/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: `${username}@noites-ermas.local`,
        password,
        email_confirm: true,
        user_metadata: { username },
      }),
    });
    if (!res.ok) throw new Error(`create ${username}: ${await res.text()}`);
    ids[role] = ((await res.json()) as { id: string }).id;
  }

  await fetch(`${url}/rest/v1/profiles?id=eq.${ids.gm}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ role: 'gm' }),
  });
  const res = await fetch(`${url}/rest/v1/characters`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ owner_id: ids.player, name: 'Ficha da Ana' }),
  });
  if (!res.ok) throw new Error(`create character: ${await res.text()}`);
}

/** Resets the test player's sheet and the confidants before every test. */
export async function resetPlayerSheet() {
  const url = process.env.E2E_SUPABASE_URL!;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  const profile = await fetch(
    `${url}/rest/v1/profiles?select=id&username=eq.${E2E_USERS.player.username}`,
    { headers },
  ).then((r) => r.json() as Promise<{ id: string }[]>);
  const ownerId = profile[0]?.id;
  if (!ownerId) throw new Error('e2e player not found; run the full suite once');
  await fetch(`${url}/rest/v1/characters?owner_id=eq.${ownerId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ data: {}, name: 'Ficha da Ana' }),
  });
  // Media: stop every channel and forget the library rows.
  await fetch(`${url}/rest/v1/playback_state?channel=neq.__none__`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      status: 'idle',
      asset_id: null,
      token: null,
      started_at: null,
      offset_ms: 0,
      start_with: null,
      stop_audio: false,
      transition: 'crossfade',
    }),
  });
  await fetch(`${url}/rest/v1/media_assets?kind=neq.__none__`, { method: 'DELETE', headers });
  // The music library's folders too (left over from earlier runs, they shift the rows).
  await fetch(`${url}/rest/v1/media_folders?name=neq.__none__`, { method: 'DELETE', headers });
  // GM notes removed.
  await fetch(`${url}/rest/v1/gm_notes?character_id=not.is.null`, { method: 'DELETE', headers });
  // GM list changes removed.
  await fetch(`${url}/rest/v1/list_items?kind=neq.__none__`, { method: 'DELETE', headers });
  // Compendium entries made by the table in earlier tests.
  await fetch(`${url}/rest/v1/compendium?id=like.*:mesa:*`, { method: 'DELETE', headers });
  // No confidants (their bonds go with them) and no social activity log.
  await fetch(`${url}/rest/v1/confidants?id=not.is.null`, { method: 'DELETE', headers });
  await fetch(`${url}/rest/v1/social_activities?id=not.is.null`, { method: 'DELETE', headers });
}
