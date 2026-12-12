import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import type { RollRow } from '../../rules/dice';
import { DiceContext, type DiceCharacter, type DiceState, type RollRequest } from './diceContext';
import { DicePanel } from './DicePanel';
import { RollToast } from './DiceToasts';
import { rollToastTone } from './rollTone';
import { useToast } from '../../ui';
import './dice.css';

const KEEP = 80;
/** The dice tumble at least this long, even when the server answers sooner. */
const MIN_TUMBLE_MS = 1150; // includes the half second the drawer takes to scroll to the log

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
  /** How many of my rolls are still tumbling. */
  const rollingRef = useRef(0);
  const [open, setOpenState] = useState(false);
  const [character, setCharacter] = useState<DiceCharacter | null>(null);
  const [secret, setSecret] = useState(false);
  const [stage, setStage] = useState<DiceState['stage']>({ pending: null, row: null, error: null });
  // Rolls by others while the drawer was closed: the Dados bookmark shows how many.
  const [unseen, setUnseen] = useState(0);
  const toast = useToast();
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  });
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const setOpen = useCallback((o: boolean) => {
    setOpenState(o);
    if (o) setUnseen(0);
  }, []);
  const setOpenRef = useRef(setOpen);

  useEffect(() => {
    const client = supabase;
    if (!client || !me) return;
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
        // My own roll waits for its tumble to end (roll() adds it then), so the log and the
        // animation finish together.
        if (p.eventType === 'INSERT' && row.user_id === me && rollingRef.current > 0) return;
        setRolls((list) => upsert(list, row));
        if (p.eventType === 'INSERT' && row.user_id !== me && !openRef.current) {
          setUnseen((n) => n + 1);
          toastRef.current.show({
            tone: rollToastTone(row),
            duration: 7000,
            content: <RollToast row={row} onOpen={() => setOpenRef.current(true)} />,
          });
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
  }, [me]);

  const roll = useCallback<DiceState['roll']>(
    async (req: RollRequest) => {
      const client = supabase;
      if (!client) return null;
      const charId =
        req.characterId ?? (req.withCharacter !== false && character ? character.id : null);
      const useChar = charId !== null;
      setStage({ pending: req.terms, row: null, error: null });
      rollingRef.current++;
      const [{ data, error }] = await Promise.all([
        client.rpc('roll_dice', {
          p_character: charId,
          p_kind: req.kind,
          p_label: req.label,
          p_terms: req.terms,
          p_modifier: req.modifier ?? 0,
          p_luck: useChar ? (req.luck ?? 0) : 0,
          p_meta: req.meta ?? {},
          p_secret: secret,
        }),
        wait(MIN_TUMBLE_MS),
      ]).finally(() => {
        rollingRef.current--;
      });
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
      unseen,
      character,
      setCharacter,
      secret,
      setSecret,
      stage,
      roll,
      addLuck,
      clear,
    }),
    [rolls, open, setOpen, unseen, character, secret, stage, roll, addLuck, clear],
  );

  return (
    <DiceContext.Provider value={value}>
      {children}
      {session && (
        <>
          <DicePanel />
        </>
      )}
    </DiceContext.Provider>
  );
}
