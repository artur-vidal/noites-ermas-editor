import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import type { CalendarMark, CalendarState } from './calendar';
import { CalendarContext } from './calendarContext';

const MARK_COLUMNS = 'id, dia, titulo, descricao, cor, oculta, autor, autor_nome';

/** Today in the game and the marked days, live for everyone (hidden marks: GM only, by RLS). */
export function CalendarProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const hasProfile = profile !== null;
  const [state, setState] = useState<CalendarState | null>(null);
  const [marks, setMarks] = useState<CalendarMark[]>([]);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId || !hasProfile) return;
    let cancelled = false;
    const load = () => {
      void client
        .from('calendar_state')
        .select('hoje, periodo, updated_at')
        .eq('id', 1)
        .maybeSingle()
        .then(({ data }) => !cancelled && data && setState(data as CalendarState));
      void client
        .from('calendar_marks')
        .select(MARK_COLUMNS)
        .order('dia')
        .then(({ data }) => !cancelled && data && setMarks(data as CalendarMark[]));
    };
    const channel = client
      .channel('calendar')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calendar_state' }, (p) => {
        if (p.eventType !== 'DELETE') setState(p.new as CalendarState);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calendar_marks' }, (p) => {
        if (p.eventType === 'DELETE') {
          const id = (p.old as { id?: string }).id;
          setMarks((l) => l.filter((m) => m.id !== id));
        } else {
          const row = p.new as CalendarMark;
          setMarks((l) => [...l.filter((m) => m.id !== row.id), row]);
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') load();
      });
    load();
    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [userId, hasProfile]);

  const patchState = useCallback(
    (change: Partial<CalendarState>) => setState((s) => (s ? { ...s, ...change } : s)),
    [],
  );
  const patchMarks = useCallback(
    (fn: (l: CalendarMark[]) => CalendarMark[]) => setMarks((l) => fn(l)),
    [],
  );
  const value = useMemo(
    () => ({ state, marks, patchState, patchMarks }),
    [state, marks, patchState, patchMarks],
  );
  return <CalendarContext.Provider value={value}>{children}</CalendarContext.Provider>;
}
