#!/usr/bin/env node
/**
 * Uploads game art from private/ (never committed) to the public `game-assets` bucket.
 *
 *   npm run assets:upload            → local Supabase (npm run db:start)
 *   npm run assets:upload -- --remote → the linked production project (asks for confirmation)
 *
 * Element icons: private/Elements/*.png (or private/Elements.zip) → game-assets/elements/<key>.png
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

// Source file name → key used by the app (src/features/sheet/elements.ts).
const ELEMENT_FILES = {
  'Physical.png': 'physical',
  'Gun.png': 'gun',
  'Fire.png': 'fire',
  'Ice.png': 'ice',
  'Electric.png': 'electric',
  'Wind.png': 'wind',
  'Psi.png': 'psy',
  'Nuclar.png': 'nuclear',
  'Bless.png': 'bless',
  'Curse.png': 'curse',
  'Almighty.png': 'almighty',
  'Ailment.png': 'ailment',
  'Healing.png': 'healing',
  'Assist.png': 'assist',
  'Passive.png': 'passive',
  'Intel.png': 'intel',
};

const remote = process.argv.includes('--remote');
const src = join('private', 'Elements');
const staging = join('private', 'tmp', 'upload', 'elements');

if (!existsSync(src)) {
  console.error(`Missing ${src}/ — extract private/Elements.zip there first.`);
  process.exit(1);
}

rmSync(join('private', 'tmp', 'upload'), { recursive: true, force: true });
mkdirSync(staging, { recursive: true });
const available = new Set(readdirSync(src));
for (const [file, key] of Object.entries(ELEMENT_FILES)) {
  if (!available.has(file)) {
    console.warn(`skip ${file} (not found)`);
    continue;
  }
  copyFileSync(join(src, file), join(staging, `${key}.png`));
}

const args = [
  'supabase',
  'storage',
  'cp',
  '-r',
  staging,
  'ss:///game-assets/',
  '--cache-control',
  'max-age=604800',
  '--experimental',
];
if (remote) args.push('--remote');
console.log(`Uploading element icons to ${remote ? 'PRODUCTION' : 'local'} storage…`);
execFileSync('npx', args, { stdio: 'inherit', shell: process.platform === 'win32' });
