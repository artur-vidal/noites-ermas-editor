import { Icon } from '../../ui';
import { useEffect, useId, useRef, useState } from 'react';
import { TYPE_ICONS } from '../sheet/elements';
import { ElementIcon } from '../sheet/ElementIcon';
import { RESISTANCE_KEYS } from '../sheet/schema';
import {
  KIND_LABEL,
  PAGE_SIZE,
  type PersonaData,
  searchCompendium,
  type CompendiumEntry,
  type CompendiumKind,
} from './compendium';

const TIERS = ['I', 'II', 'III', 'V', 'VI'];
const SPELL_TYPES = [
  'Físico',
  'Fogo',
  'Gelo',
  'Vento',
  'Raio',
  'Nuclear',
  'Psicocinese',
  'Luz',
  'Trevas',
  'Onipotente',
  'Cura',
  'Buff',
  'Debuff',
  'Status',
  'Intel',
  'Defesa',
  'Miscelânea',
  'Água',
  'Terra',
];

function Row({ label, value }: { label: string; value: unknown }) {
  if (typeof value !== 'string' || !value.trim()) return null;
  return (
    <div className="comp-row">
      <span className="comp-row-label">{label}</span> {value}
    </div>
  );
}

/** Everything about one entry. */
export function EntryDetails({ e }: { e: CompendiumEntry }) {
  const d = e.dados as Record<string, unknown>;
  return (
    <div className="comp-details">
      {e.kind === 'magia' && (
        <>
          <Row label="Categorias" value={d.categorias} />
          <Row label="Tempo" value={d.tempo} />
          <Row label="Alcance" value={d.alcance} />
          <Row label="Duração" value={d.duracao} />
          <Row label="Efeito" value={d.efeito} />
        </>
      )}
      {e.kind === 'arma' && (
        <>
          <Row label="Dano" value={d.dano} />
          <Row label="Alcance" value={d.alcance} />
          <Row label="Extra" value={d.extra} />
        </>
      )}
      {e.kind === 'armadura' && (
        <>
          <Row label="Redução de dano" value={d.reducao} />
          <Row label="Bônus" value={d.bonus} />
        </>
      )}
      {(e.kind === 'acessorio' || e.kind === 'item') && (
        <>
          <Row label="Efeito" value={d.efeito} />
          <Row label="Raridade" value={d.raridade} />
        </>
      )}
      {e.kind === 'persona' && <PersonaDetails d={e.dados} />}
      {typeof d.descricao === 'string' && d.descricao && <p className="comp-desc">{d.descricao}</p>}
      <div className="hint">
        {typeof d.custo === 'string' && d.custo ? `${d.custo} · ` : ''}
        {e.fonte}
        {e.pagina ? `, p. ${e.pagina}` : ''}
      </div>
    </div>
  );
}

const RES_LABEL: Record<string, string> = Object.fromEntries(
  RESISTANCE_KEYS.map((r) => [r.key, r.label]),
);

function PersonaDetails({ d }: { d: Partial<PersonaData> }) {
  const res = Object.entries(d.resistencias ?? {});
  return (
    <>
      <Row label="PV" value={d.pv !== undefined ? String(d.pv) : ''} />
      <Row
        label="Atributos"
        value={Object.entries(d.atributos ?? {})
          .map(([k, v]) => `${k} ${v}`)
          .join(' · ')}
      />
      <Row label="Bônus de Habilidade" value={d.bonus} />
      <Row label="Carta de Magia" value={d.carta} />
      <Row label="Recompensa" value={d.recompensa} />
      <Row label="Habilidade Natural" value={d.habilidadeNatural} />
      <Row label="Disposição" value={d.disposicao} />
      <Row
        label="Interações"
        value={res.map(([k, v]) => `${v} a ${RES_LABEL[k] ?? k}`).join(' · ')}
      />
      {(d.habilidades ?? []).map((h) => (
        <Row key={h.nome} label={h.nome} value={h.texto || '—'} />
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

/** Search with filters; `onPick` adds a "use this" button to each entry. */
export function CompendiumBrowser({
  kinds,
  onPick,
  pickLabel = 'Adicionar',
  autoFocus = false,
}: {
  kinds: CompendiumKind[];
  onPick?: (e: CompendiumEntry) => void;
  pickLabel?: string;
  autoFocus?: boolean;
}) {
  const [kind, setKind] = useState<CompendiumKind>(kinds[0]!);
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const [tier, setTier] = useState('');
  const [results, setResults] = useState<CompendiumEntry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const id = useId();
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      searchCompendium({
        kinds: [kind],
        q,
        tipo: kind === 'magia' ? tipo : undefined,
        tier: kind === 'magia' ? tier : undefined,
        page,
      })
        .then((r) => {
          if (!cancelled) {
            setResults(r.entries);
            setTotal(r.total);
            setError(null);
          }
        })
        .catch((e: Error) => !cancelled && setError(e.message));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [kind, q, tipo, tier, page]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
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
              onClick={() => {
                setKind(k);
                setPage(0);
                setResults(null);
              }}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      )}
      <div className="comp-filters">
        <label className="label comp-q">
          Buscar
          <input
            className="input"
            type="search"
            value={q}
            placeholder="Nome, efeito, categoria…"
            autoFocus={autoFocus}
            onChange={(e) => filter(setQ)(e.target.value)}
          />
        </label>
        {kind === 'magia' && (
          <>
            <label className="label">
              Tipo
              <select
                className="input"
                value={tipo}
                onChange={(e) => filter(setTipo)(e.target.value)}
              >
                <option value="">Todos</option>
                {SPELL_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="label">
              Tier
              <select
                className="input"
                value={tier}
                onChange={(e) => filter(setTier)(e.target.value)}
              >
                <option value="">Todos</option>
                {TIERS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>

      {error && <p className="form-error">{error}</p>}
      {results === null ? (
        <p className="hint">Carregando…</p>
      ) : results.length === 0 ? (
        <p className="hint">
          Nada encontrado. Se o compêndio estiver vazio, o mestre importa o arquivo em Compêndio.
        </p>
      ) : (
        <ul className="plain-list comp-list" aria-label="Resultados">
          {results.map((e) => {
            const isOpen = open === e.id;
            const tipoIcon =
              e.kind === 'magia' ? TYPE_ICONS[(e.dados.tipo ?? '').split(' / ')[0]!] : undefined;
            return (
              <li key={e.id} className={`comp-item ${isOpen ? 'is-open' : ''}`}>
                <div className="comp-item-head">
                  <button
                    type="button"
                    className="comp-item-name"
                    aria-expanded={isOpen}
                    aria-controls={`${id}-${e.id}`}
                    onClick={() => setOpen(isOpen ? null : e.id)}
                  >
                    {tipoIcon && e.kind === 'magia' && (
                      <ElementIcon icon={tipoIcon} label={e.dados.tipo ?? ''} />
                    )}
                    <strong>{e.nome}</strong>
                    <span className="hint">{summary(e)}</span>
                  </button>
                  {onPick && (
                    <button
                      type="button"
                      className="btn-ghost btn-xs"
                      aria-label={`${pickLabel}: ${e.nome}`}
                      onClick={() => {
                        onPick(e);
                        setPicked((p) => [...p, e.id]);
                      }}
                    >
                      {pickLabel}
                      {picked.includes(e.id) && (
                        <Icon name="check" size={14} label="já adicionada" />
                      )}
                    </button>
                  )}
                </div>
                {isOpen && (
                  <div id={`${id}-${e.id}`}>
                    <EntryDetails e={e} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {results !== null && total > PAGE_SIZE && (
        <nav className="comp-pager" aria-label="Páginas">
          <button
            type="button"
            className="btn-ghost btn-xs"
            disabled={page === 0}
            onClick={() => goTo(page - 1)}
          >
            ← Anterior
          </button>
          <span className="hint" aria-live="polite">
            Página {page + 1} de {pages} · {page * PAGE_SIZE + 1}–
            {Math.min(total, (page + 1) * PAGE_SIZE)} de {total}
          </span>
          <button
            type="button"
            className="btn-ghost btn-xs"
            disabled={page >= pages - 1}
            onClick={() => goTo(page + 1)}
          >
            Próxima →
          </button>
        </nav>
      )}
    </div>
  );
}
