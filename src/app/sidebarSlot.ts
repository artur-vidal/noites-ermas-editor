import { createContext, useContext } from 'react';

/** DOM node in the sidebar where pages can render extra content (via a portal). */
export const SidebarSlotContext = createContext<HTMLElement | null>(null);

export function useSidebarSlot(): HTMLElement | null {
  return useContext(SidebarSlotContext);
}
