import type { KeyboardEvent } from 'react';

/**
 * Arrow-key navigation for a tablist: ←/→ (and Home/End) move to the next tab, select it and
 * focus it. Tabs are found by their data-tab attribute inside the list.
 */
export function rovingKeyDown<T extends { id: string }>(
  e: KeyboardEvent<HTMLElement>,
  items: readonly T[],
  index: number,
  select: (id: string) => void,
) {
  let next: number;
  if (e.key === 'ArrowRight') next = (index + 1) % items.length;
  else if (e.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = items.length - 1;
  else return;
  e.preventDefault();
  const item = items[next];
  if (!item) return;
  select(item.id);
  const list = e.currentTarget.closest('[role="tablist"]');
  list?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(item.id)}"]`)?.focus();
}
