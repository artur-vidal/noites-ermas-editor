import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import type { RollRow } from '../../rules/dice';
import { DiceContext, type DiceCharacter, type DiceState, type RollRequest } from './diceContext';
import { DicePanel } from './DicePanel';
import { DiceToasts } from './DiceToasts';
import './dice.css';

const KEEP = 80;
/** The dice tumble at least this long, even when the server answers sooner. */
const MIN_TUMBLE_MS = 650;

const COLUMNS =
  'id, user_id, character_id, who, character_name, kind, label, dice, modifier, luck, total, meta, secret, at';

function upsert(list: RollRow[], row: RollRow): RollRow[] {
  const rest = list.filter((r) => r.id !== row.id);
  return [row, ...rest].sort((a, b) => b.id - a.id).slice(0, KEEP);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function message(e: { message?: string } | null | undefined): string {
  const m = e?.message ?? 'Erro desconhecido';
  if (/not allowed/.test(m)) return 'Você não pode rolar por esta ficha.';
  if (/too many dice/.test(m)) return 'No máximo 200 dados por vez.';
  return m;
}

/** Shared dice log for the whole table, plus the roller panel. Rolls happen in the database. */
export function DiceProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const me = profile?.id ?? null;
  const [rolls, setRolls] = useState<RollRow[]>([]);
  const [open, setOpenState] = useState(false);
  const [character, setCharacter] = useState<DiceCharacter | null>(null);
  const [secret, setSecret] = useState(false);
  const [stage, setStage] = useState<DiceState['stage']>({ pending: null, row: null, error: null });
  const [toasts, setToasts] = useState<RollRow[]>([]);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const setOpen = useCallback((o: boolean) => {
    setOpenState(o);
    if (o) setToasts([]);
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client || !session) return;
    let cancelled = false;

    const load = () =>
      client
        .from('dice_rolls')
        .select(COLUMNS)
        .order('id', { ascending: false })
        .limit(KEEP)
        .then(({ data }) => {
          if (!cancelled && data) setRolls(data as RollRow[]);
        });

    const channel = client
      .channel('dice_rolls')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dice_rolls' }, (p) => {
        if (p.eventType === 'DELETE') {
          const id = (p.old as { id?: number }).id;
          setRolls((list) => (id === undefined ? [] : list.filter((r) => r.id !== id)));
          return;
        }
        const row = p.new as RollRow;
        setRolls((list) => upsert(list, row));
        if (p.eventType === 'INSERT' && row.user_id !== me && !openRef.current) {
          setToasts((t) => [row, ...t].slice(0, 3));
          setTimeout(() => setToasts((t) => t.filter((x) => x.id !== row.id)), 7000);
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void load();
      });

    void load();
    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [session, me]);

  const roll = useCallback<DiceState['roll']>(
    async (req: RollRequest) => {
      const client = supabase;
      if (!client) return null;
      const useChar = req.withCharacter !== false && character !== null;
      setStage({ pending: req.terms, row: null, error: null });
      const [{ data, error }] = await Promise.all([
        client.rpc('roll_dice', {
          p_character: useChar ? character!.id : null,
          p_kind: req.kind,
          p_label: req.label,
          p_terms: req.terms,
          p_modifier: req.modifier ?? 0,
          p_luck: useChar ? (req.luck ?? 0) : 0,
          p_meta: req.meta ?? {},
          p_secret: secret,
        }),
        wait(MIN_TUMBLE_MS),
      ]);
      if (error || !data) {
        setStage({ pending: null, row: null, error: message(error) });
        return null;
      }
      const row = data as RollRow;
      setRolls((list) => upsert(list, row));
      setStage({ pending: null, row, error: null });
      return row;
    },
    [character, secret],
  );

  const addLuck = useCallback<DiceState['addLuck']>(async (rollId, n) => {
    if (!supabase) return 'Sem conexão';
    const { data, error } = await supabase.rpc('add_luck_to_roll', { p_roll: rollId, p_luck: n });
    if (error || !data) return message(error);
    const row = data as RollRow;
    setRolls((list) => upsert(list, row));
    setStage((s) => (s.row?.id === row.id ? { ...s, row } : s));
    return null;
  }, []);

  const clear = useCallback(async () => {
    if (!supabase) return;
    await supabase.from('dice_rolls').delete().gt('id', 0);
    setRolls([]);
  }, []);

  const value = useMemo<DiceState>(
    () => ({
      rolls,
      open,
      setOpen,
      character,
      setCharacter,
      secret,
      setSecret,
      stage,
      roll,
      addLuck,
      clear,
    }),
    [rolls, open, setOpen, character, secret, stage, roll, addLuck, clear],
  );

  return (
    <DiceContext.Provider value={value}>
      {children}
      {session && (
        <>
          <DicePanel />
          <DiceToasts toasts={toasts} onOpen={() => setOpen(true)} />
        </>
      )}
    </DiceContext.Provider>
  );
}
