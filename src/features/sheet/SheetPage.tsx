import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../app/auth/context';
import { SheetSkeleton } from '../../app/Shell';
import {
  Button,
  Card,
  EmptyState,
  Icon,
  Note,
  SkeletonSheet,
  Tabs,
  type IconName,
  type NoteTone,
  type TabItem,
} from '../../ui';
import { GmNotes } from '../gm/GmNotes';
import { useDiceActions, useDiceCharacter } from '../dice/diceContext';
import { SheetFiles } from './SheetFiles';
import {
  SheetContext,
  useDerived,
  useDerivedSelect,
  useGmOnlyLock,
  useIsNpcSheet,
  useSheetActions,
  useSheetSelect,
} from './context';
import { NpcBond, NpcSheetNpcs } from './NpcSheetLink';
import { useNpcsOfSheet } from '../npcSheets/npcSheets';
import { sheetBaseOf } from './sheetRoute';
import { whenIdle } from '../../lib/idle';
import { ComboField, NumberField, TextField } from './fields';
import { ARCANAS } from './schema';
import { useGameLists } from '../campaign/gameListsContext';
import { CombateTab } from './CombateTab';
import { FichaTab } from './FichaTab';
import { ImageDrop } from './ImageDrop';
import { prefetchSheetImages } from './images';
import { supabaseTransport } from './supabaseTransport';
import { SheetSync, type SyncStatus } from './sync';
import { lazyPart } from '../../app/lazyPart';
import './sheet.css';
import './sheet-mobile.css';

// The less used tabs are fetched on demand (and preloaded while the browser is idle, so
// switching to them is still instant): they are a quarter of the app's code.
const ClasseTab = lazyPart(() => import('./class/ClasseTab').then((m) => m.ClasseTab));
const InformacoesTab = lazyPart(() => import('./InformacoesTab').then((m) => m.InformacoesTab));
const PersonaTab = lazyPart(() => import('./PersonaTab').then((m) => m.PersonaTab));
const preloadTabs = () => {
  ClasseTab.preload();
  InformacoesTab.preload();
  PersonaTab.preload();
};

const TABS = [
  { key: 'ficha', label: 'Ficha', icon: 'sheet' },
  { key: 'combate', label: 'Combate', icon: 'combat' },
  { key: 'classe', label: 'Classe', icon: 'actions' },
  { key: 'informacoes', label: 'Informações', icon: 'lists' },
  { key: 'persona', label: 'Persona', icon: 'persona' },
] as const satisfies readonly { key: string; label: string; icon: IconName }[];
type Tab = (typeof TABS)[number]['key'];

const STATUS_TEXT: Record<SyncStatus, string> = {
  loading: 'carregando…',
  saved: 'salvo',
  pending: 'mudanças pendentes…',
  saving: 'salvando…',
  offline: 'sem conexão · tentando de novo',
  error: 'erro ao carregar',
};
const STATUS_TONE: Record<SyncStatus, NoteTone> = {
  loading: 'pencil',
  saved: 'glow',
  pending: 'ember',
  saving: 'pencil',
  offline: 'ember',
  error: 'blood',
};

export function SheetPage() {
  const { id, tab } = useParams();
  const base = sheetBaseOf(useLocation().pathname);
  const sync = useMemo(
    () => (id && supabase ? new SheetSync(id, supabaseTransport(supabase)) : null),
    [id],
  );

  useEffect(() => {
    if (!sync) return;
    const s = sync;
    void s.start();

    const warn = (e: BeforeUnloadEvent) => {
      if (s.hasUnsavedChanges()) {
        s.flush();
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      s.dispose();
    };
  }, [sync]);

  if (!TABS.some((t) => t.key === tab)) return <Navigate to={`${base}/${id}/ficha`} replace />;
  if (!sync || !id) return <SheetSkeleton />;

  return (
    <SheetContext.Provider value={sync}>
      <SheetView id={id} tab={tab as Tab} base={base} />
    </SheetContext.Provider>
  );
}

/**
 * The page around the tabs. It reads only the few values it shows (not the whole sheet), so
 * a keystroke re-renders the edited field and the tab that uses it, not the whole page.
 */
function SheetView({ id, tab, base }: { id: string; tab: Tab; base: string }) {
  const isGm = useAuth().profile?.role === 'gm';
  const npc = useIsNpcSheet();
  const npcIds = useNpcsOfSheet(npc ? id : null);
  const navigate = useNavigate();
  const dice = useDiceActions();
  const lists = useGameLists();
  const gmOnly = useGmOnlyLock();
  const hasClass = useDerivedSelect((d) => d.classe.def !== undefined && d.classe.def !== null);
  const levelFromExp = useDerivedSelect((d) => d.levelFromExp);
  useFillPlayerName();
  useEffect(() => whenIdle(preloadTabs), []);

  const unavailable = useUnavailable();

  if (unavailable !== null) {
    return (
      <Card title="Ficha indisponível">
        <p className="body sheet-muted">Ela não existe ou você não tem acesso. ({unavailable})</p>
      </Card>
    );
  }

  const tabs: TabItem[] = TABS.filter((t) => t.key !== 'classe' || hasClass).map((t) => ({
    id: t.key,
    // NPC sheets keep only the biography there.
    label: npc && t.key === 'informacoes' ? 'Biografia' : t.label,
    icon: t.icon,
  }));

  return (
    <>
      <DiceCharacterSync id={id} />
      <PrefetchSheetArt />
      <header className="sheet-head">
        <div className="sheet-head-top">
          <div className="sheet-portrait">
            <ImageDrop
              characterId={id}
              path={['ficha', 'identidade', 'retrato']}
              name="retrato"
              label="Retrato"
              height={200}
            />
          </div>
          <div className="sheet-head-id">
            <TextField
              path={['ficha', 'identidade', 'personagem']}
              label="Personagem"
              placeholder="Novo personagem"
              className="sheet-name-field"
              inputClassName="display-l sheet-name"
            />
          </div>
          <div className="sheet-head-actions">
            <SaveStatus />
            <Button icon="dice" onClick={() => dice.setOpen(true)}>
              Rolar dados
            </Button>
          </div>
        </div>
        <div className="sheet-head-fields">
          <ComboField
            path={['ficha', 'identidade', 'classe']}
            label="Classe"
            options={lists.classes.map((c) => c.name)}
          />
          <ComboField path={['ficha', 'identidade', 'arcana']} label="Arcano" options={ARCANAS} />
          {npc ? (
            <NpcSheetNpcs npcIds={npcIds} />
          ) : (
            <TextField path={['ficha', 'identidade', 'jogador']} label="Jogador" />
          )}
          <NumberField
            path={['ficha', 'identidade', 'nivel']}
            label="Nível"
            auto={levelFromExp}
            locked={gmOnly}
          />
        </div>
        {npc && <NpcBond npcIds={npcIds} />}
      </header>
      <div className="sheet-tabs-wrap">
        <Tabs
          items={tabs}
          value={tab}
          onChange={(t) => navigate(`${base}/${id}/${t}`)}
          label="Seções da ficha"
        >
          <div className="sheet-tab">
            <Suspense fallback={<SkeletonSheet lines={5} />}>
              {tab === 'ficha' && <FichaTab />}
              {tab === 'combate' && <CombateTab />}
              {tab === 'classe' && <ClasseTab />}
              {tab === 'informacoes' && <InformacoesTab />}
              {tab === 'persona' && <PersonaTab characterId={id} />}
            </Suspense>
          </div>
        </Tabs>
      </div>
      {isGm && (
        <Card tone="sunken" eyebrow={npc ? 'Anotações' : 'Só o mestre vê'}>
          <GmNotes characterId={id} />
        </Card>
      )}
      {/* The sheet's files and history, out of the way at the end of the page. */}
      <footer className="sheet-foot-tools">
        {isGm && (
          <Link to={`/mestre/historico/${id}`} className="vg-btn vg-btn-ghost vg-btn-sm">
            <Icon name="history" size={16} />
            <span className="vg-btn-label">Histórico</span>
          </Link>
        )}
        <SheetFiles characterId={id} />
      </footer>
    </>
  );
}

/**
 * Quick rolls in the dice panel use this sheet while it is open. Its own component: it
 * follows every change of the derived numbers without re-rendering the page around it.
 */
function DiceCharacterSync({ id }: { id: string }) {
  const d = useDerived();
  const name = useSheetSelect((s) => s.sheet.ficha.identidade.personagem || 'Novo personagem');
  const npc = useIsNpcSheet();
  const luck = useSheetSelect((s) => (npc ? 0 : (s.sheet.ficha.vitais.cargasSorte ?? 0)));
  const diceCharacter = useMemo(
    () => ({ id, name, derived: d, luck, noLuck: npc }),
    [id, name, d, luck, npc],
  );
  useDiceCharacter(diceCharacter);
  return null;
}

/**
 * Downloads the portrait now and every persona's art once the browser is idle, so switching
 * personas shows it at once without competing with the sheet's first paint.
 */
function PrefetchSheetArt() {
  const key = useSheetSelect((s) =>
    [s.sheet.ficha.identidade.retrato, ...s.sheet.personas.map((p) => p.arte)].join('|'),
  );
  useEffect(() => {
    const [portrait = '', ...art] = key.split('|');
    prefetchSheetImages([portrait]);
    return whenIdle(() => prefetchSheetImages(art, 'low'));
  }, [key]);
  return null;
}

/**
 * A sheet whose "Jogador" is empty when it opens gets the owner's account name written in
 * (once per opening, so clearing the field on purpose sticks until the next visit).
 */

function useFillPlayerName() {
  const ownerName = useOwnerName();
  // NPC sheets have no player.
  const ready = useSheetSelect(
    (s) => s.row !== null && s.status !== 'loading' && s.row.kind !== 'npc',
  );
  const empty = useSheetSelect((s) => !s.sheet.ficha.identidade.jogador?.trim());
  const { set } = useSheetActions();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !ready || !ownerName) return;
    done.current = true;
    if (empty) set(['ficha', 'identidade', 'jogador'], ownerName);
  }, [ready, ownerName, empty, set]);
}

/** The sheet owner's account name: the default for the "Jogador" field. */
function useOwnerName(): string {
  const { profile } = useAuth();
  const ownerId = useSheetSelect((s) => s.row?.owner_id ?? null);
  const [fetched, setFetched] = useState<{ id: string; name: string } | null>(null);
  const own = profile && ownerId === profile.id;
  useEffect(() => {
    if (!ownerId || own || !supabase) return;
    let alive = true;
    void supabase
      .from('profiles')
      .select('display_name, username')
      .eq('id', ownerId)
      .maybeSingle()
      .then(({ data }) => {
        const p = data as { display_name: string; username: string } | null;
        if (alive && p) setFetched({ id: ownerId, name: p.display_name || p.username });
      });
    return () => {
      alive = false;
    };
  }, [ownerId, own]);
  if (own) return profile.display_name || profile.username;
  return fetched && fetched.id === ownerId ? fetched.name : '';
}

/** Load error message when the sheet couldn't be opened at all, else null. */
function useUnavailable(): string | null {
  return useSheetSelect((s) => (s.status === 'error' && !s.row ? (s.error ?? '') : null));
}

/** Own component: status changes ("salvando…") re-render only this, not the whole sheet. */
function SaveStatus() {
  const status = useSheetSelect((s) => s.status);
  return (
    <p className={`sync-status is-${status}`} role="status" aria-live="polite">
      {/* Remounts on each change, so "salvo" writes itself in like ink. */}
      <Note key={status} tone={STATUS_TONE[status]} write={status === 'saved'}>
        {STATUS_TEXT[status]}
      </Note>
    </p>
  );
}

/** /ficha → the player's own (first) sheet. */
export function MySheetRedirect() {
  const [target, setTarget] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!supabase) return;
    void supabase
      .from('characters')
      .select('id')
      .order('created_at')
      .limit(1)
      .then(({ data }) => setTarget(data?.[0]?.id ?? null));
  }, []);

  if (target === undefined) return <SheetSkeleton />;
  if (target === null) {
    return (
      <Card>
        <EmptyState icon="sheet" title="Você ainda não tem uma ficha.">
          O mestre cria a ficha e ela aparece aqui.
        </EmptyState>
      </Card>
    );
  }
  return <Navigate to={`/ficha/${target}/ficha`} replace />;
}
