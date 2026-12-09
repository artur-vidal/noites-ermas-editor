import { createContext, useContext } from 'react';
import type { Handout } from './handouts';

export interface HandoutValue {
  /** Shows a handout on this screen only, the way players see it. */
  preview: (h: Handout, localUrl?: string | null) => void;
}

export const HandoutContext = createContext<HandoutValue>({ preview: () => {} });

export function useHandoutPreview(): HandoutValue['preview'] {
  return useContext(HandoutContext).preview;
}
