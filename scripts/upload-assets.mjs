#!/usr/bin/env node
/**
 * Uploads game art from private/ (never committed) to the public `game-assets` bucket.
 *
 *   npm run assets:upload            → local Supabase (npm run db:start)
 *   npm run assets:upload -- --remote → the linked production project (asks for confirmation)
 *   …-- --remote --yes                → production without the prompt (when the user agreed)
 *   …-- --only=equipment              → just one folder (elements, socials or equipment)
 *
 * Element icons: private/Elements/*.png (or private/Elements.zip) → game-assets/elements/<key>.png
 * Social skill icons: private/Socials/*.png → game-assets/socials/<key>.png
 * Equipment icons: private/Equipment/*.png → game-assets/equipment/<kebab-name>.png
 *   ("Grenade Launchers.png" → grenade-launchers.png; the compendium file names the key)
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

// Source file name → social skill key (src/features/sheet/schema.ts SOCIAL_SKILLS).
const SOCIAL_FILES = {
  'Knowledge.png': 'conhecimento',
  'Discipline.png': 'disciplina',
  'Kindness.png': 'empatia',
  'Charm.png': 'charme',
  'Expression.png': 'expressao',
  'Guts.png': 'coragem',
};

// Every PNG in private/Equipment, keyed by its name in kebab case.
const kebab = (file) =>
  file
    .replace(/\.png$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
const EQUIPMENT_DIR = join('private', 'Equipment');
const EQUIPMENT_FILES = existsSync(EQUIPMENT_DIR)
  ? Object.fromEntries(
      readdirSync(EQUIPMENT_DIR)
        .filter((f) => /\.png$/i.test(f))
        .map((f) => [f, kebab(f)]),
    )
  : {};

const remote = process.argv.includes('--remote');
const yes = process.argv.includes('--yes');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length);
const SETS = [
  { name: 'element', src: join('private', 'Elements'), folder: 'elements', files: ELEMENT_FILES },
  { name: 'social skill', src: join('private', 'Socials'), folder: 'socials', files: SOCIAL_FILES },
  { name: 'equipment', src: EQUIPMENT_DIR, folder: 'equipment', files: EQUIPMENT_FILES },
];
const uploadRoot = join('private', 'tmp', 'upload');

rmSync(uploadRoot, { recursive: true, force: true });
let staged = 0;
const folders = [];
for (const set of SETS) {
  if (only && set.folder !== only) continue;
  if (!existsSync(set.src)) {
    console.warn(`skip ${set.name} icons: missing ${set.src}/`);
    continue;
  }
  const staging = join(uploadRoot, set.folder);
  mkdirSync(staging, { recursive: true });
  folders.push(staging);
  const available = new Set(readdirSync(set.src));
  for (const [file, key] of Object.entries(set.files)) {
    if (!available.has(file)) {
      console.warn(`skip ${set.src}/${file} (not found)`);
      continue;
    }
    copyFileSync(join(set.src, file), join(staging, `${key}.png`));
    staged++;
  }
}
if (!staged) {
  console.error('Nothing to upload. Put the icons in private/Elements/ and private/Socials/.');
  process.exit(1);
}

console.log(`Uploading ${staged} icons to ${remote ? 'PRODUCTION' : 'local'} storage…`);
for (const folder of folders) {
  // `cp -r <dir>` keeps the folder name: …/upload/elements → game-assets/elements/.
  const args = [
    'supabase',
    'storage',
    'cp',
    '-r',
    folder,
    'ss:///game-assets/',
    '--cache-control',
    'max-age=604800',
    '--experimental',
  ];
  if (remote) args.push('--remote');
  if (remote && yes) args.push('--yes');
  execFileSync('npx', args, { stdio: 'inherit', shell: process.platform === 'win32' });
}
