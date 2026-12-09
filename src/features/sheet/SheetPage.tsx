import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, Navigate, useParams } from 'react-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../app/auth/context';
import { useSidebarSlot } from '../../app/sidebarSlot';
import { GmNotes } from '../gm/GmNotes';
import { useDiceCharacter } from '../dice/diceContext';
import { SheetFiles } from './SheetFiles';
import { SheetContext, useDerived, useSheet, useSheetSelect } from './context';
import { ClasseTab } from './class/ClasseTab';
import { CombateTab } from './CombateTab';
import { FichaTab } from './FichaTab';
import { ImageDrop } from './ImageDrop';
import { InformacoesTab } from './InformacoesTab';
import { PersonaTab } from './PersonaTab';
import { supabaseTransport } from './supabaseTransport';
import { SheetSync, type SyncStatus } from './sync';
import './sheet.css';

const TABS = [
  { key: 'ficha', label: 'Ficha' },
  { key: 'combate', label: 'Combate' },
  { key: 'classe', label: 'Classe' },
  { key: 'informacoes', label: 'Informações' },
  { key: 'persona', label: 'Persona' },
] as const;
type Tab = (typeof TABS)[number]['key'];

const STATUS_TEXT: Record<SyncStatus, string> = {
  loading: 'Carregando…',
  saved: 'Salvo',
  pending: 'Alterações não salvas…',
  saving: 'Salvando…',
  offline: 'Sem conexão — tentando de novo',
  error: 'Erro ao carregar',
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
  if (!sync || !id) return <p className="hint">Carregando…</p>;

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
  const slot = useSidebarSlot();
  const ident = sheet.ficha.identidade;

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
      <section className="card">
        <h1 className="card-title">Ficha indisponível</h1>
        <p className="hint">Ela não existe ou você não tem acesso. ({unavailable})</p>
      </section>
    );
  }

  const sidebar = (
    <div className="sheet-side">
      <div className="sheet-id-card">
        <ImageDrop
          characterId={id}
          path={['ficha', 'identidade', 'retrato']}
          name="retrato"
          label="Retrato"
        />
        <div>
          <div className={`sheet-id-name ${ident.personagem ? '' : 'is-empty'}`}>
            {ident.personagem || 'Novo personagem'}
          </div>
          <div className="hint">
            {ident.classe || 'Classe —'} · Nv. {d.level}
          </div>
        </div>
      </div>
      <nav className="nav-list" aria-label="Telas da ficha">
        {TABS.filter((t) => t.key !== 'classe' || d.classe.def).map((t) => (
          <NavLink key={t.key} to={`/ficha/${id}/${t.key}`} className="nav">
            {t.label}
          </NavLink>
        ))}
      </nav>
      {isGm && (
        <div className="gm-side">
          <Link to={`/mestre/historico/${id}`} className="nav">
            Histórico desta ficha
          </Link>
          <GmNotes characterId={id} />
        </div>
      )}
      <SheetFiles characterId={id} />
      <SaveStatus />
    </div>
  );

  return (
    <>
      {slot && createPortal(sidebar, slot)}
      {tab === 'ficha' && <FichaTab />}
      {tab === 'combate' && <CombateTab />}
      {tab === 'classe' && <ClasseTab />}
      {tab === 'informacoes' && <InformacoesTab />}
      {tab === 'persona' && <PersonaTab characterId={id} />}
    </>
  );
}

/** Load error message when the sheet couldn't be opened at all, else null. */
function useUnavailable(): string | null {
  return useSheetSelect((s) => (s.status === 'error' && !s.row ? (s.error ?? '') : null));
}

/** Own component: status changes ("Salvando…") re-render only this, not the whole sheet. */
function SaveStatus() {
  const status = useSheetSelect((s) => s.status);
  return (
    <p className={`sync-status is-${status}`} role="status" aria-live="polite">
      <span className="sync-dot" aria-hidden />
      {STATUS_TEXT[status]}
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

  if (target === undefined) return <p className="hint">Carregando…</p>;
  if (target === null) {
    return (
      <section className="card">
        <h1 className="card-title">Sem ficha</h1>
        <p className="hint">Você ainda não tem uma ficha. Fale com o mestre.</p>
      </section>
    );
  }
  return <Navigate to={`/ficha/${target}/ficha`} replace />;
}
