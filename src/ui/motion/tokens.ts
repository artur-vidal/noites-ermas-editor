/* Generated from tokens.json by scripts/build-tokens.mjs — do not edit. */
/** Durations in ms. Same values as the --dur-* and --stagger CSS variables. */
export const DURATION = {
  instant: 100,
  fast: 160,
  base: 240,
  slow: 360,
  moment: 700,
  stagger: 30,
} as const;

/** Easings. Same values as the --ease-* CSS variables. */
export const EASING = {
  out: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  in: 'cubic-bezier(0.4, 0, 1, 1)',
  paper: 'cubic-bezier(0.34, 1.3, 0.64, 1)',
  glow: 'cubic-bezier(0.45, 0, 0.55, 1)',
} as const;
