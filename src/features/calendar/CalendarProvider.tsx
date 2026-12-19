import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import { subscribeThenLoad } from '../../lib/realtime';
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
  // The marks (a whole campaign of them) are fetched only once the calendar page asks for
  // them; the badge and the GM's home need just today's state.
  const marksWanted = useRef(false);
  const loadMarksRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId || !hasProfile) return;
    let cancelled = false;
    let joined = false;
    /** A mark changed while the list was being fetched: fetch again when it lands. */
    let fetching = false;
    let stale = false;
    const loadMarks = () => {
      if (fetching) {
        stale = true;
        return;
      }
      fetching = true;
      stale = false;
      void client
        .from('calendar_marks')
        .select(MARK_COLUMNS)
        .order('dia')
        .then(({ data }) => {
          fetching = false;
          if (cancelled) return;
          if (data) setMarks(data as CalendarMark[]);
          if (stale) loadMarks();
        });
    };
    const load = () => {
      joined = true;
      void client
        .from('calendar_state')
        .select('hoje, periodo, updated_at')
        .eq('id', 1)
        .maybeSingle()
        .then(({ data }) => !cancelled && data && setState(data as CalendarState));
      if (marksWanted.current) loadMarks();
    };
    loadMarksRef.current = () => {
      if (joined) loadMarks();
    };
    const channel = client
      .channel('calendar')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calendar_state' }, (p) => {
        if (p.eventType !== 'DELETE') setState(p.new as CalendarState);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calendar_marks' }, (p) => {
        if (!marksWanted.current) return;
        if (fetching) stale = true;
        if (p.eventType === 'DELETE') {
          const id = (p.old as { id?: string }).id;
          setMarks((l) => l.filter((m) => m.id !== id));
        } else {
          const row = p.new as CalendarMark;
          setMarks((l) => [...l.filter((m) => m.id !== row.id), row]);
        }
      });
    const stop = subscribeThenLoad(channel, load);
    return () => {
      cancelled = true;
      loadMarksRef.current = null;
      stop();
      void client.removeChannel(channel);
    };
  }, [userId, hasProfile]);

  const loadMarks = useCallback(() => {
    if (marksWanted.current) return;
    marksWanted.current = true;
    loadMarksRef.current?.();
  }, []);

  const patchState = useCallback(
    (change: Partial<CalendarState>) => setState((s) => (s ? { ...s, ...change } : s)),
    [],
  );
  const patchMarks = useCallback(
    (fn: (l: CalendarMark[]) => CalendarMark[]) => setMarks((l) => fn(l)),
    [],
  );
  const value = useMemo(
    () => ({ state, marks, loadMarks, patchState, patchMarks }),
    [state, marks, loadMarks, patchState, patchMarks],
  );
  return <CalendarContext.Provider value={value}>{children}</CalendarContext.Provider>;
}
