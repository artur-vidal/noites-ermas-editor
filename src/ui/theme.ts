/**
 * Noite (dark) / Dia (light) theme. The choice lives on `<html data-theme>`.
 * Order: the account's choice (cached in localStorage) → Noite. index.html runs the same logic
 * inline before first paint, so there is no flash.
 * The OS preference (`prefers-color-scheme`) joins the chain after the Phase 5 Dia pass, when
 * every screen reads well on Dia (docs/REDESIGN.md §3, §8).
 */
export type Theme = 'dark' | 'light';

export const THEME_KEY = 'vg-theme';

export function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light';
}

/** The account's explicit choice, or null when there is none. */
export function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return isTheme(v) ? v : null;
  } catch {
    return null;
  }
}

export function resolveTheme(choice: Theme | null = storedTheme()): Theme {
  return choice ?? 'dark';
}

export function applyTheme(theme: Theme = resolveTheme()) {
  document.documentElement.dataset.theme = theme;
}

/** Saves the choice (null = default) and applies it. */
export function setTheme(choice: Theme | null) {
  try {
    if (choice) localStorage.setItem(THEME_KEY, choice);
    else localStorage.removeItem(THEME_KEY);
  } catch {
    // Private mode or blocked storage: the theme still applies for this visit.
  }
  applyTheme(resolveTheme(choice));
}
