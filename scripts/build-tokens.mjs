#!/usr/bin/env node
/**
 * Generates src/ui/tokens.css from src/ui/tokens.json (the Vagalumes design system tokens).
 *
 *   npm run tokens          → write the CSS
 *   npm run tokens -- --check → fail if the CSS is out of date (used in CI)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'src/ui/tokens.json');
const OUT = join(root, 'src/ui/tokens.css');

export function buildTokensCss(t) {
  const themed = [...t.color.tokens, ...t.shadow.tokens];
  const themeBlock = (id) =>
    themed.map((tok) => `  --${tok.name}: ${tok.value[id]};`).join('\n') +
    `\n  color-scheme: ${id === 'light' ? 'light' : 'dark'};`;

  const flat = [
    ...t.spacing.tokens,
    ...t.radius.tokens,
    ...t.tilt.tokens,
    ...t.zIndex.tokens,
    ...t.size.tokens,
    ...t.motion.tokens,
  ];
  const fam = Object.entries(t.type.families)
    .map(([k, v]) => `  --font-${k}: ${v};`)
    .join('\n');

  const styles = t.type.groups.flatMap((g) =>
    g.styles.map((s) => {
      const lines = [
        `  font-family: var(--font-${g.family});`,
        `  font-size: ${s.fontSize};`,
        `  line-height: ${s.lineHeight};`,
        `  font-weight: ${s.fontWeight};`,
      ];
      if (s.letterSpacing) lines.push(`  letter-spacing: ${s.letterSpacing};`);
      if (s.fontStyle) lines.push(`  font-style: ${s.fontStyle};`);
      return `.${s.name} {\n${lines.join('\n')}\n}`;
    }),
  );

  const reduced = t.motion.tokens
    .filter((m) => m.name.startsWith('dur-') || m.name === 'stagger')
    .map((m) => `    --${m.name}: 1ms;`)
    .join('\n');

  return `/* Vagalumes design tokens. Generated from tokens.json by scripts/build-tokens.mjs — do not edit. */
:root,
[data-theme='dark'] {
${themeBlock('dark')}
}
[data-theme='light'] {
${themeBlock('light')}
}
:root {
${flat.map((tok) => `  --${tok.name}: ${tok.value};`).join('\n')}
${fam}
}
@media (prefers-reduced-motion: reduce) {
  :root {
${reduced}
  }
}
${styles.join('\n')}
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const css = buildTokensCss(JSON.parse(readFileSync(SRC, 'utf8')));
  if (process.argv.includes('--check')) {
    if (readFileSync(OUT, 'utf8') !== css) {
      console.error('src/ui/tokens.css is out of date. Run: npm run tokens');
      process.exit(1);
    }
  } else {
    writeFileSync(OUT, css);
    console.log('Wrote src/ui/tokens.css');
  }
}
