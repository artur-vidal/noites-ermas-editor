#!/usr/bin/env node
/**
 * Loads private/compendium/compendium.json (built from the books on your PC, never committed)
 * into the LOCAL Supabase. For production, the GM imports the same file in the app
 * (Compêndio → Importar arquivo), so no secret key ever leaves this machine.
 *
 *   npm run compendium:seed
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const file = 'private/compendium/compendium.json';
if (!existsSync(file)) {
  console.error(`Missing ${file}. Build it with: python private/compendium/build.py`);
  process.exit(1);
}

const raw = execSync('npx supabase status -o json', { encoding: 'utf8' });
const status = JSON.parse(raw.slice(raw.indexOf('{')));
const url = status.API_URL;
if (!/127\.0\.0\.1|localhost/.test(url)) {
  console.error(`Refusing to seed a non-local Supabase: ${url}`);
  process.exit(1);
}
const headers = {
  apikey: status.SECRET_KEY,
  Authorization: `Bearer ${status.SECRET_KEY}`,
  'Content-Type': 'application/json',
  Prefer: 'resolution=merge-duplicates',
};

const entries = JSON.parse(readFileSync(file, 'utf8'));
for (let i = 0; i < entries.length; i += 200) {
  const batch = entries.slice(i, i + 200);
  const res = await fetch(`${url}/rest/v1/compendium`, {
    method: 'POST',
    headers,
    body: JSON.stringify(batch),
  });
  if (!res.ok) {
    console.error(await res.text());
    process.exit(1);
  }
}
console.log(`Loaded ${entries.length} entries into the local compendium.`);
