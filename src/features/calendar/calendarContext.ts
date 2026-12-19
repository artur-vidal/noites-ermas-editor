import { createContext, useContext } from 'react';
import type { CalendarMark, CalendarState } from './calendar';

export interface CalendarValue {
  state: CalendarState | null;
  /** Empty until someone calls loadMarks() (the calendar page); then kept live. */
  marks: CalendarMark[];
  loadMarks: () => void;
  patchState: (change: Partial<CalendarState>) => void;
  patchMarks: (fn: (l: CalendarMark[]) => CalendarMark[]) => void;
}

export const CalendarContext = createContext<CalendarValue | null>(null);

export function useCalendar(): CalendarValue {
  const ctx = useContext(CalendarContext);
  if (!ctx) throw new Error('useCalendar must be used inside <CalendarProvider>');
  return ctx;
}
