import {
  BottomSheet,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Loading,
  Note,
  Select,
  SkeletonRows,
  Tabs,
  useConfirm,
} from '../../ui';
import { PHONE, useMediaQuery } from '../../ui/useMediaQuery';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { equipmentIconUrl, RESISTANCE_ICONS, TYPE_ICONS } from '../sheet/elements';
import { ElementIcon } from '../sheet/ElementIcon';
import { RESISTANCE_KEYS } from '../sheet/schema';
import { NewEntryForm } from './NewEntryForm';
import { NEW_LABEL } from './newEntry';
import {
  applyFilters,
  emptyFilters,
  KIND_FILTERS,
  optionsFor,
  typeOptions,
  type FilterState,
  type SortKey,
} from './filters';
import { useAuth } from '../../app/auth/context';
import {
  deleteTableEntry,
  isTableEntry,
  setEntryHidden,
  KIND_LABEL,
  PAGE_SIZE,
  type PersonaData,
  searchCompendium,
  type CompendiumEntry,
  type CompendiumKind,
} from './compendium';

function Row({
  label,
  value,
  wide = false,
  tone,
}: {
  label: string;
  value: unknown;
  /** Long text: the whole line instead of a column. */
  wide?: boolean;
  tone?: 'tide';
}) {
  if (typeof value !== 'string' || !value.trim()) return null;
  return (
    <div className={`comp-def ${wide ? 'is-wide' : ''}`}>
      <dt>{label}</dt>
      <dd className={tone ? `is-${tone}` : undefined}>{value}</dd>
    </div>
  );
}

/** Everything about one entry. */
export function EntryDetails({ e }: { e: CompendiumEntry }) {
  const d = e.dados as Record<string, unknown>;
  return (
    <div className="comp-details">
      {e.kind === 'persona' && <PersonaTypes d={e.dados} />}
      <dl className="comp-defs">
        <Row label="Custo" value={d.custo} tone="tide" />
        {e.kind === 'magia' && (
          <>
            <Row label="Tempo" value={d.tempo} />
            <Row label="Alcance" value={d.alcance} />
            <Row label="Duração" value={d.duracao} />
            <Row label="Categorias" value={d.categorias} wide />
            <Row label="Efeito" value={d.efeito} wide />
          </>
        )}
        {e.kind === 'arma' && (
          <>
            <Row label="Dano" value={d.dano} />
            <Row label="Alcance" value={d.alcance} />
            <Row label="Extra" value={d.extra} wide />
          </>
        )}
        {e.kind === 'armadura' && (
          <>
            <Row label="Redução de dano" value={d.reducao} />
            <Row label="Bônus" value={d.bonus} wide />
          </>
        )}
        {(e.kind === 'acessorio' || e.kind === 'item') && (
          <>
            <Row label="Raridade" value={d.raridade} />
            <Row label="Efeito" value={d.efeito} wide />
          </>
        )}
        {e.kind === 'persona' && <PersonaDetails d={e.dados} />}
      </dl>
      {typeof d.descricao === 'string' && d.descricao && <p className="comp-desc">{d.descricao}</p>}
      <p className="data comp-source">
        {e.fonte}
        {e.pagina ? `, p. ${e.pagina}` : ''}
      </p>
    </div>
  );
}

const RES_LABEL: Record<string, string> = Object.fromEntries(
  RESISTANCE_KEYS.map((r) => [r.key, r.label]),
);

const RES_TONE: Record<string, string> = {
  Fraco: 'blood',
  Absorve: 'ember',
  Resiste: 'tide',
  Anula: 'tide',
  Reflete: 'tide',
};

/** A creature's types and its interactions, as icons. */
function PersonaTypes({ d }: { d: Partial<PersonaData> }) {
  const tipos = (d.tipo ?? '')
    .split('/')
    .map((t) => t.trim())
    .filter(Boolean);
  const res = Object.entries(d.resistencias ?? {}).filter(([, v]) => v);
  if (tipos.length === 0 && res.length === 0) return null;
  return (
    <div className="comp-types">
      {tipos.length > 0 && (
        <div className="comp-types-group">
          <span className="comp-types-label">Tipos</span>
          <ul className="comp-types-list" aria-label="Tipos">
            {tipos.map((t) => (
              <li key={t} className="comp-type">
                <ElementIcon icon={TYPE_ICONS[t]} label={t} showLabel />
              </li>
            ))}
          </ul>
        </div>
      )}
      {res.length > 0 && (
        <div className="comp-types-group">
          <span className="comp-types-label">Interações</span>
          <ul className="comp-types-list" aria-label="Interações">
            {res.map(([k, v]) => (
              <li key={k} className={`comp-res is-${RES_TONE[v] ?? 'neutral'}`}>
                <ElementIcon icon={RESISTANCE_ICONS[k]} label={RES_LABEL[k] ?? k} />
                <span>
                  {v} <span className="comp-res-of">a {RES_LABEL[k] ?? k}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function PersonaDetails({ d }: { d: Partial<PersonaData> }) {
  return (
    <>
      <Row label="PV" value={d.pv !== undefined ? String(d.pv) : ''} />
      <Row label="Disposição" value={d.disposicao} />
      <Row label="Recompensa" value={d.recompensa} />
      <Row
        label="Atributos"
        value={Object.entries(d.atributos ?? {})
          .map(([k, v]) => `${k} ${v}`)
          .join(' · ')}
        wide
      />
      <Row label="Bônus de Habilidade" value={d.bonus} wide />
      <Row label="Carta de Magia" value={d.carta} wide />
      <Row label="Habilidade Natural" value={d.habilidadeNatural} wide />
      {(d.habilidades ?? []).map((h) => (
        <Row key={h.nome} label={h.nome} value={h.texto || '—'} wide />
      ))}
    </>
  );
}

function summary(e: CompendiumEntry): string {
  const d = e.dados as Record<string, string | undefined>;
  switch (e.kind) {
    case 'magia':
      return [d.tipo, d.tier && `Tier ${d.tier}`].filter(Boolean).join(' · ');
    case 'arma':
      return [d.categoria, d.dano].filter(Boolean).join(' · ');
    case 'armadura':
      return d.reducao ? `RD ${d.reducao}` : '';
    case 'persona': {
      const p = e.dados;
      return [p.arcana, p.nivel !== undefined && `Nv. ${p.nivel}`, p.tipo]
        .filter(Boolean)
        .join(' · ');
    }
    default:
      return d.secao && d.secao !== 'Acessórios' ? d.secao : (d.efeito ?? '').slice(0, 60);
  }
}

/** A spell's type ("Fogo"), or '' for other entries. */
function spellType(e: CompendiumEntry): string {
  return e.kind === 'magia' ? ((e.dados as { tipo?: string }).tipo ?? '') : '';
}

/** Icon for an entry: the spell's type; otherwise none. */
function entryIcon(e: CompendiumEntry) {
  return e.kind === 'magia' ? TYPE_ICONS[spellType(e).split(' / ')[0]!] : undefined;
}

/** Kinds whose rows have an icon column (armor and Personas have none). */
const ICON_KINDS: CompendiumKind[] = ['magia', 'arma', 'acessorio', 'item'];

/** The spell's type, or the picture of a weapon, accessory or item. */
function EntryIcon({ e }: { e: CompendiumEntry }) {
  const [failed, setFailed] = useState(false);
  if (e.kind === 'magia') {
    const icon = entryIcon(e);
    return icon ? <ElementIcon icon={icon} label={spellType(e)} /> : null;
  }
  const key = (e.dados as { icone?: string }).icone;
  const url = key ? equipmentIconUrl(key) : null;
  if (!url || failed) return null;
  return (
    <img
      src={url}
      alt=""
      className="comp-equip-img"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

/** The current page as a number to type; Enter or leaving the field goes there (1…pages). */
function PageInput({
  page,
  pages,
  onGo,
}: {
  page: number;
  pages: number;
  onGo: (page: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Math.trunc(Number(draft));
    setDraft(null);
    if (draft.trim() === '' || !Number.isFinite(n)) return;
    const target = Math.min(pages, Math.max(1, n)) - 1;
    if (target !== page) onGo(target);
  };
  return (
    <input
      className="comp-pager-input"
      inputMode="numeric"
      aria-label="Página atual"
      value={draft ?? String(page + 1)}
      style={{ width: `${Math.max(1, String(pages).length)}ch` }}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value.replace(/[^\d-]/g, ''))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setDraft(null);
      }}
      onBlur={commit}
    />
  );
}

/** The open entry, in the page's side panel. */
function EntryPanel({
  e,
  onDelete,
  onToggleHidden,
}: {
  e: CompendiumEntry;
  onDelete?: () => void;
  onToggleHidden?: () => void;
}) {
  const sub = e.kind === 'magia' ? spellType(e) : summary(e);
  const hasIcon = e.kind === 'magia' ? !!entryIcon(e) : !!(e.dados as { icone?: string }).icone;
  return (
    <div className="comp-panel" key={e.id}>
      <div className="comp-panel-head">
        {hasIcon && ICON_KINDS.includes(e.kind) && (
          <span className="comp-panel-icon">
            <EntryIcon e={e} />
          </span>
        )}
        <div className="comp-panel-titles">
          <p className="eyebrow comp-panel-eyebrow">
            {KIND_LABEL[e.kind]}
            {sub ? ` · ${sub}` : ''}
          </p>
          <h2 className="title comp-panel-title">{e.nome}</h2>
        </div>
      </div>
      <EntryDetails e={e} />
      {(onToggleHidden || onDelete) && (
        <div className="comp-panel-actions">
          {onToggleHidden && (
            <>
              <span className="small comp-panel-state">
                {e.oculto ? (
                  <>
                    <b>Oculta</b> · só você vê
                  </>
                ) : (
                  <>
                    <b>Revelada</b> · os jogadores veem
                  </>
                )}
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon={e.oculto ? 'eye' : 'eye-off'}
                onClick={onToggleHidden}
              >
                {e.oculto ? 'Revelar aos jogadores' : 'Ocultar dos jogadores'}
              </Button>
            </>
          )}
          {onDelete && (
            <Button variant="ghost" size="sm" icon="trash" onClick={onDelete}>
              Apagar do compêndio
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Search with filters; `onPick` adds a "use this" button to each entry. `layout="page"` is the
 * Compêndio page: index tabs, the list on the left and the open entry beside it. Inside a
 * picker (a dialog) entries open in place.
 */
export function CompendiumBrowser({
  kinds,
  onPick,
  pickLabel = 'Adicionar',
  autoFocus = false,
  layout = 'inline',
  heading,
  counts,
}: {
  kinds: CompendiumKind[];
  onPick?: (e: CompendiumEntry) => void;
  pickLabel?: string;
  autoFocus?: boolean;
  layout?: 'inline' | 'page';
  /** Page layout: the page's eyebrow and title; the search goes beside them. */
  heading?: ReactNode;
  /** Page layout: entries per category, shown on the tabs. */
  counts?: Partial<Record<CompendiumKind, number>>;
}) {
  const asPage = layout === 'page';
  const phone = useMediaQuery(PHONE);
  const [kind, setKind] = useState<CompendiumKind>(kinds[0]!);
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<FilterState>(() => emptyFilters(kinds[0]!));
  /** Every entry of the tab matching the search; filters, order and pages apply on top. */
  const [all, setAll] = useState<CompendiumEntry[] | null>(null);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [openEntry, setOpenEntry] = useState<CompendiumEntry | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [reload, setReload] = useState(0);
  const isGm = useAuth().profile?.role === 'gm';
  const confirm = useConfirm();
  const id = useId();
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      searchCompendium({ kinds: [kind], q, all: true })
        .then((r) => {
          if (!cancelled) {
            setAll(r.entries);
            setError(null);
          }
        })
        .catch((e: Error) => !cancelled && setError(e.message));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [kind, q, reload]);

  const filtered = useMemo(() => (all ? applyFilters(all, filters) : null), [all, filters]);
  const total = filtered?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const results = filtered ? filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : null;
  const setField = (k: string, v: string) => {
    setFilters((f) => ({ ...f, fields: { ...f.fields, [k]: v } }));
    setPage(0);
  };
  const toggleTipo = (t: string) => {
    setFilters((f) => ({
      ...f,
      tipos: f.tipos.includes(t) ? f.tipos.filter((x) => x !== t) : [...f.tipos, t],
    }));
    setPage(0);
  };
  /** A new search or filter starts again from the first page. */
  function filter<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setPage(0);
    };
  }
  function goTo(p: number) {
    setPage(p);
    setOpen(null);
    top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  const chooseKind = (k: string) => {
    setKind(k as CompendiumKind);
    setPage(0);
    setAll(null);
    setFilters(emptyFilters(k as CompendiumKind));
    setOpenEntry(null);
    setCreating(false);
  };

  const search = (
    <Field label="Buscar" className="comp-q">
      <Input
        type="search"
        value={q}
        placeholder="Nome, efeito, categoria…"
        autoFocus={autoFocus}
        onChange={(e) => filter(setQ)(e.target.value)}
      />
    </Field>
  );

  const spec = KIND_FILTERS[kind];
  const kindTypes = spec.tipos && all ? typeOptions(all) : [];
  const filterBar = (
    <div className="comp-filters">
      {!asPage && search}
      {spec.selects.map((sf) => (
        <Field key={sf.field} label={sf.label} className="comp-filter">
          <Select
            value={filters.fields[sf.field] ?? ''}
            onChange={(e) => setField(sf.field, e.target.value)}
            options={[
              { value: '', label: 'Todos' },
              ...optionsFor(all ?? [], sf.field).map((v) => ({ value: v, label: v })),
            ]}
          />
        </Field>
      ))}
      {spec.sorts.length > 1 && (
        <Field label="Ordenar por" className="comp-filter">
          <Select
            value={filters.sort}
            onChange={(e) => {
              setFilters((f) => ({ ...f, sort: e.target.value as SortKey }));
              setPage(0);
            }}
            options={spec.sorts}
          />
        </Field>
      )}
      {kindTypes.length > 0 && (
        <div className="comp-type-filter" role="group" aria-label="Filtrar por tipo">
          <span className="vg-field-label">Tipos</span>
          <div className="comp-type-toggles">
            {kindTypes.map((t) => {
              const on = filters.tipos.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  className={`comp-type-toggle ${on ? 'is-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggleTipo(t)}
                >
                  <ElementIcon icon={TYPE_ICONS[t]} label={t} showLabel />
                </button>
              );
            })}
            {filters.tipos.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFilters((f) => ({ ...f, tipos: [] }));
                  setPage(0);
                }}
              >
                Limpar tipos
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const list =
    results === null ? (
      <Loading>
        <SkeletonRows rows={8} lead={28} trail lines={1} />
      </Loading>
    ) : results.length === 0 ? (
      <EmptyState icon="compendium" title="Nada encontrado.">
        Se o compêndio estiver vazio, o mestre importa o arquivo em Compêndio.
      </EmptyState>
    ) : (
      <ul className="comp-list" aria-label="Resultados">
        {results.map((e) => {
          const isOpen = asPage ? openEntry?.id === e.id : open === e.id;
          return (
            <li
              key={e.id}
              className={`comp-item ${isOpen ? 'is-open' : ''} ${e.oculto ? 'is-hidden' : ''}`}
            >
              <div className="comp-item-head">
                <button
                  type="button"
                  className={`comp-item-name ${ICON_KINDS.includes(e.kind) ? '' : 'no-icon'}`}
                  aria-expanded={isOpen}
                  aria-controls={asPage ? `${id}-panel` : `${id}-${e.id}`}
                  onClick={() => {
                    if (asPage) setOpenEntry(isOpen ? null : e);
                    else setOpen(isOpen ? null : e.id);
                  }}
                >
                  {ICON_KINDS.includes(e.kind) && (
                    <span className="comp-item-icon">
                      <EntryIcon e={e} />
                    </span>
                  )}
                  <strong>
                    {e.nome}
                    {e.oculto && <span className="comp-hidden-tag">oculta</span>}
                  </strong>
                  <span className="small comp-item-sum">{summary(e)}</span>
                  <span className="data comp-item-cost">
                    {(e.dados as { custo?: string }).custo ?? ''}
                  </span>
                  <span className="data comp-item-src">
                    {e.fonte}
                    {e.pagina ? ` p. ${e.pagina}` : ''}
                  </span>
                </button>
                {onPick && (
                  <Button
                    variant={picked.includes(e.id) ? 'ghost' : 'secondary'}
                    size="sm"
                    icon={picked.includes(e.id) ? 'check' : 'plus'}
                    aria-label={`${pickLabel}: ${e.nome}`}
                    onClick={() => {
                      onPick(e);
                      setPicked((p) => [...p, e.id]);
                    }}
                  >
                    {pickLabel}
                  </Button>
                )}
              </div>
              {!asPage && isOpen && (
                <div id={`${id}-${e.id}`} className="comp-inline-details">
                  <EntryDetails e={e} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );

  const pager = results !== null && total > PAGE_SIZE && (
    <nav className="comp-pager" aria-label="Páginas">
      <span className="data comp-pager-text">
        Página <PageInput page={page} pages={pages} onGo={goTo} /> de {pages}
        <span aria-live="polite">
          {' '}
          · {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} de {total}
        </span>
      </span>
      <div className="comp-pager-buttons">
        <Button
          variant="secondary"
          size="sm"
          icon="chevron-left"
          disabled={page === 0}
          onClick={() => goTo(page - 1)}
        >
          Anterior
        </Button>
        <Button
          variant="secondary"
          size="sm"
          iconEnd="chevron-right"
          disabled={page >= pages - 1}
          onClick={() => goTo(page + 1)}
        >
          Próxima
        </Button>
      </div>
    </nav>
  );

  const sidePanel = creating ? (
    <NewEntryForm
      key={kind}
      kind={kind}
      onCancel={() => setCreating(false)}
      onSaved={(entry) => {
        setCreating(false);
        setOpenEntry(entry);
        setReload((n) => n + 1);
      }}
    />
  ) : openEntry ? (
    <EntryPanel
      e={openEntry}
      onToggleHidden={
        isGm
          ? async () => {
              const next = !openEntry.oculto;
              await setEntryHidden(openEntry.id, next);
              setOpenEntry({ ...openEntry, oculto: next });
              setReload((n) => n + 1);
            }
          : undefined
      }
      onDelete={
        isGm && isTableEntry(openEntry.id)
          ? async () => {
              const ok = await confirm({
                title: `Apagar "${openEntry.nome}" do compêndio?`,
                body: 'Fichas que já usam continuam com o que copiaram.',
                tone: 'danger',
                confirmLabel: 'Apagar',
              });
              if (!ok) return;
              await deleteTableEntry(openEntry.id);
              setOpenEntry(null);
              setReload((n) => n + 1);
            }
          : undefined
      }
    />
  ) : (
    <Note tone="pencil">escolha uma entrada para ler aqui</Note>
  );

  if (asPage) {
    return (
      <div className="comp-browser is-page" ref={top}>
        <header className="page-head comp-head">
          {heading}
          <div className="comp-head-search">{search}</div>
        </header>
        {/* The tabs sit on the sheet: no gap between the tab row and its panel. */}
        <div className="comp-tabs">
          <Tabs
            items={kinds.map((k) => ({ id: k, label: KIND_LABEL[k], count: counts?.[k] }))}
            value={kind}
            onChange={chooseKind}
            label="Categorias do compêndio"
          >
            <Card>
              <div className="comp-page">
                <section className="comp-main">
                  {isGm && (
                    <div className="comp-new-bar">
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="plus"
                        onClick={() => {
                          setOpenEntry(null);
                          setCreating(true);
                        }}
                      >
                        {NEW_LABEL[kind]}
                      </Button>
                    </div>
                  )}
                  {filterBar}
                  {error && <p className="form-error">{error}</p>}
                  {list}
                  {pager}
                </section>
                {/* Phones: the open entry rises in a bottom sheet instead (below). */}
                {!phone && (
                  <aside className="comp-side" id={`${id}-panel`} aria-label="Entrada aberta">
                    {sidePanel}
                  </aside>
                )}
              </div>
            </Card>
          </Tabs>
        </div>
        {phone && (
          <BottomSheet
            open={creating || openEntry !== null}
            onClose={() => {
              setCreating(false);
              setOpenEntry(null);
            }}
            label={openEntry ? openEntry.nome : 'Nova entrada'}
            tall={creating}
          >
            <div id={`${id}-panel`}>{sidePanel}</div>
          </BottomSheet>
        )}
      </div>
    );
  }

  return (
    <div className="comp-browser" ref={top}>
      {kinds.length > 1 && (
        <div className="dice-segment" role="tablist" aria-label="Tipo de entrada">
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-checked={k === kind}
              aria-selected={k === kind}
              onClick={() => chooseKind(k)}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      )}
      {filterBar}
      {error && <p className="form-error">{error}</p>}
      {list}
      {pager}
    </div>
  );
}
