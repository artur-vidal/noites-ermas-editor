#!/usr/bin/env node
/**
 * Generates src/ui/tokens.css and src/ui/motion/tokens.ts from src/ui/tokens.json (the Vagalumes
 * design system tokens).
 *
 *   npm run tokens            → write both files
 *   npm run tokens -- --check → fail if either is out of date (used in CI)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'src/ui/tokens.json');
const OUT = join(root, 'src/ui/tokens.css');
const OUT_MOTION = join(root, 'src/ui/motion/tokens.ts');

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

  // Reduced motion: the OS setting, or data-motion="reduce" on <html> (the /dev/ui motion lab).
  const reduced = (indent) =>
    t.motion.tokens
      .filter((m) => m.reduced != null)
      .map((m) => `${indent}--${m.name}: ${m.reduced};`)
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
${reduced('    ')}
  }
}
:root[data-motion='reduce'] {
${reduced('  ')}
}
${styles.join('\n')}
`;
}

/** Motion tokens for the JS helpers (Web Animations API needs numbers and easing strings). */
export function buildMotionTs(t) {
  const camel = (name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  const dur = t.motion.tokens.filter((m) => m.name.startsWith('dur-') || m.name === 'stagger');
  const ease = t.motion.tokens.filter((m) => m.name.startsWith('ease-'));
  const entries = (list, toValue) =>
    list
      .map((m) => `  ${camel(m.name.replace(/^(dur|ease)-/, ''))}: ${toValue(m.value)},`)
      .join('\n');
  return `/* Generated from tokens.json by scripts/build-tokens.mjs — do not edit. */
/** Durations in ms. Same values as the --dur-* and --stagger CSS variables. */
export const DURATION = {
${entries(dur, (v) => String(parseFloat(v)))}
} as const;

/** Easings. Same values as the --ease-* CSS variables. */
export const EASING = {
${entries(ease, (v) => `'${v}'`)}
} as const;
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tokens = JSON.parse(readFileSync(SRC, 'utf8'));
  const outputs = [
    [OUT, buildTokensCss(tokens)],
    [OUT_MOTION, buildMotionTs(tokens)],
  ];
  const rel = (f) => f.slice(root.length + 1).replaceAll('\\', '/');
  if (process.argv.includes('--check')) {
    const stale = outputs.filter(([f, text]) => !existsSync(f) || readFileSync(f, 'utf8') !== text);
    if (stale.length) {
      console.error(`${stale.map(([f]) => rel(f)).join(', ')} out of date. Run: npm run tokens`);
      process.exit(1);
    }
  } else {
    mkdirSync(dirname(OUT_MOTION), { recursive: true });
    for (const [f, text] of outputs) {
      writeFileSync(f, text);
      console.log(`Wrote ${rel(f)}`);
    }
  }
}
