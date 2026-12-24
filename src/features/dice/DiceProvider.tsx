import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import { supabase } from '../../lib/supabase';
import type { RollRow } from '../../rules/dice';
import {
  DiceActionsContext,
  DiceBadgeContext,
  DiceBusyContext,
  DiceReadyContext,
  DiceViewContext,
  type DiceActions,
  type DiceCharacter,
  type DiceView,
  type RollRequest,
} from './diceContext';
import { RollToast } from './DiceToasts';
import { rollToastTone } from './rollTone';
import { useToast } from '../../ui';
import { PHONE } from '../../ui/useMediaQuery';
import { lazyPart } from '../../app/lazyPart';
import { whenIdle } from '../../lib/idle';
import './dice.css';

/** The drawer's code is fetched when the browser is idle after login (or on the first open). */
const DicePanel = lazyPart(() => import('./DicePanel').then((m) => m.DicePanel));

const KEEP = 80;
/** The dice tumble at least this long, even when the server answers sooner. */
const MIN_TUMBLE_MS = 1150; // includes the half second the drawer takes to scroll to the log

const COLUMNS =
  'id, user_id, character_id, who, character_name, kind, label, dice, modifier, luck, total, meta, secret, at';

function upsert(list: RollRow[], row: RollRow): RollRow[] {
  const rest = list.filter((r) => r.id !== row.id);
  return [row, ...rest].sort((a, b) => b.id - a.id).slice(0, KEEP);
}

/** A fetched log, plus the rolls that arrived live after the fetch's snapshot. */
function mergeLoaded(loaded: RollRow[], list: RollRow[]): RollRow[] {
  const newest = loaded[0]?.id ?? 0;
  const later = list.filter((r) => r.id > newest);
  return later.length ? [...later, ...loaded].slice(0, KEEP) : loaded;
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
  const [stage, setStage] = useState<DiceView['stage']>({ pending: null, row: null, error: null });
  // roll() reads these when called, so it can stay the same function all session.
  const characterRef = useRef(character);
  const secretRef = useRef(secret);
  useEffect(() => {
    characterRef.current = character;
    secretRef.current = secret;
  }, [character, secret]);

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

  // The table's log is fetched only once someone looks at it (the drawer, the GM's home);
  // until then toasts and the badge come from realtime alone.
  const loadRef = useRef<(() => void) | null>(null);
  const logWantedRef = useRef(false);

  useEffect(() => {
    const client = supabase;
    if (!client || !me) return;
    let cancelled = false;
    let joined = false;

    const load = () =>
      void client
        .from('dice_rolls')
        .select(COLUMNS)
        .order('id', { ascending: false })
        .limit(KEEP)
        .then(({ data }) => {
          if (!cancelled && data) setRolls((list) => mergeLoaded(data as RollRow[], list));
        });
    // Before the join, the SUBSCRIBED callback below does the fetch.
    loadRef.current = () => {
      if (joined) load();
    };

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
          // Phones: no popup over the sheet; the count on the Dados button says it all.
          if (window.matchMedia?.(PHONE).matches) return;
          toastRef.current.show({
            tone: rollToastTone(row),
            duration: 7000,
            content: <RollToast row={row} onOpen={() => setOpenRef.current(true)} />,
          });
        }
      })
      .subscribe((status) => {
        // (Re)joined: fetch what the live feed may have missed, if the log is in use. The first
        // join usually happens before anyone opens the drawer, so nothing is fetched then.
        joined = status === 'SUBSCRIBED';
        if (joined && logWantedRef.current) load();
      });

    return () => {
      cancelled = true;
      loadRef.current = null;
      void client.removeChannel(channel);
    };
  }, [me]);

  const loadLog = useCallback(() => {
    if (logWantedRef.current) return;
    logWantedRef.current = true;
    loadRef.current?.();
  }, []);

  const roll = useCallback<DiceActions['roll']>(async (req: RollRequest) => {
    const client = supabase;
    if (!client) return null;
    const character = characterRef.current;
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
        p_secret: secretRef.current,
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
  }, []);

  const addLuck = useCallback<DiceActions['addLuck']>(async (rollId, n) => {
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

  const getCharacter = useCallback(() => characterRef.current, []);
  const actions = useMemo<DiceActions>(
    () => ({ setOpen, setCharacter, getCharacter, setSecret, roll, addLuck, loadLog, clear }),
    [setOpen, getCharacter, roll, addLuck, loadLog, clear],
  );
  const view = useMemo<DiceView>(
    () => ({ rolls, open, unseen, character, secret, stage }),
    [rolls, open, unseen, character, secret, stage],
  );
  const badge = useMemo(() => ({ open, unseen }), [open, unseen]);
  const busy = stage.pending !== null;
  const signedIn = session !== null;
  useEffect(() => (signedIn ? whenIdle(DicePanel.preload) : undefined), [signedIn]);

  return (
    <DiceActionsContext.Provider value={actions}>
      <DiceViewContext.Provider value={view}>
        <DiceBadgeContext.Provider value={badge}>
          <DiceBusyContext.Provider value={busy}>
            <DiceReadyContext.Provider value={character !== null && !busy}>
              {children}
              {/* Closed, the drawer renders nothing: mount it (and fetch its code) only open. */}
              {session && open && (
                <Suspense fallback={null}>
                  <DicePanel />
                </Suspense>
              )}
            </DiceReadyContext.Provider>
          </DiceBusyContext.Provider>
        </DiceBadgeContext.Provider>
      </DiceViewContext.Provider>
    </DiceActionsContext.Provider>
  );
}
