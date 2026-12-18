import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../app/auth/context';
import { SheetSkeleton } from '../../app/Shell';
import {
  Button,
  Card,
  EmptyState,
  Icon,
  Note,
  Tabs,
  type IconName,
  type NoteTone,
  type TabItem,
} from '../../ui';
import { GmNotes } from '../gm/GmNotes';
import { useDice, useDiceCharacter } from '../dice/diceContext';
import { SheetFiles } from './SheetFiles';
import {
  SheetContext,
  useDerived,
  useGmOnlyLock,
  useSheet,
  useSheetActions,
  useSheetSelect,
} from './context';
import { ComboField, NumberField, TextField } from './fields';
import { ARCANAS } from './schema';
import { useGameLists } from '../campaign/gameListsContext';
import { ClasseTab } from './class/ClasseTab';
import { CombateTab } from './CombateTab';
import { FichaTab } from './FichaTab';
import { ImageDrop } from './ImageDrop';
import { prefetchSheetImages } from './images';
import { InformacoesTab } from './InformacoesTab';
import { PersonaTab } from './PersonaTab';
import { supabaseTransport } from './supabaseTransport';
import { SheetSync, type SyncStatus } from './sync';
import './sheet.css';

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

  if (!TABS.some((t) => t.key === tab)) return <Navigate to={`/ficha/${id}/ficha`} replace />;
  if (!sync || !id) return <SheetSkeleton />;

  return (
    <SheetContext.Provider value={sync}>
      <SheetView id={id} tab={tab as Tab} />
    </SheetContext.Provider>
  );
}

function SheetView({ id, tab }: { id: string; tab: Tab }) {
  const sheet = useSheet();
  const d = useDerived();
  const isGm = useAuth().profile?.role === 'gm';
  const navigate = useNavigate();
  const dice = useDice();
  const ident = sheet.ficha.identidade;
  const lists = useGameLists();
  const gmOnly = useGmOnlyLock();
  useFillPlayerName();
  usePrefetchSheetArt();

  const unavailable = useUnavailable();
  // Quick rolls in the dice panel use this sheet while it is open.
  const luck = sheet.ficha.vitais.cargasSorte ?? 0;
  const name = ident.personagem || 'Novo personagem';
  const diceCharacter = useMemo(
    () => (unavailable === null ? { id, name, derived: d, luck } : null),
    [unavailable, id, name, d, luck],
  );
  useDiceCharacter(diceCharacter);

  if (unavailable !== null) {
    return (
      <Card title="Ficha indisponível">
        <p className="body sheet-muted">Ela não existe ou você não tem acesso. ({unavailable})</p>
      </Card>
    );
  }

  const tabs: TabItem[] = TABS.filter((t) => t.key !== 'classe' || d.classe.def).map((t) => ({
    id: t.key,
    label: t.label,
    icon: t.icon,
  }));

  return (
    <>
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
          <TextField path={['ficha', 'identidade', 'jogador']} label="Jogador" />
          <NumberField
            path={['ficha', 'identidade', 'nivel']}
            label="Nível"
            auto={d.levelFromExp}
            locked={gmOnly}
          />
        </div>
      </header>
      <div className="sheet-tabs-wrap">
        <Tabs
          items={tabs}
          value={tab}
          onChange={(t) => navigate(`/ficha/${id}/${t}`)}
          label="Seções da ficha"
        >
          <div className="sheet-tab">
            {tab === 'ficha' && <FichaTab />}
            {tab === 'combate' && <CombateTab />}
            {tab === 'classe' && <ClasseTab />}
            {tab === 'informacoes' && <InformacoesTab />}
            {tab === 'persona' && <PersonaTab characterId={id} />}
          </div>
        </Tabs>
      </div>
      {isGm && (
        <Card tone="sunken" eyebrow="Só o mestre vê">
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
 * A sheet whose "Jogador" is empty when it opens gets the owner's account name written in
 * (once per opening, so clearing the field on purpose sticks until the next visit).
 */
/** Downloads every persona's art when the sheet opens, so switching personas shows it at once. */
function usePrefetchSheetArt() {
  const sheet = useSheet();
  const key = [sheet.ficha.identidade.retrato, ...sheet.personas.map((p) => p.arte)].join('|');
  useEffect(() => {
    prefetchSheetImages(key.split('|'));
  }, [key]);
}

function useFillPlayerName() {
  const ownerName = useOwnerName();
  const ready = useSheetSelect((s) => s.row !== null && s.status !== 'loading');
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
