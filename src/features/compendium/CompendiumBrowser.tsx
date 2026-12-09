import { useEffect, useId, useState } from 'react';
import { TYPE_ICONS } from '../sheet/elements';
import { ElementIcon } from '../sheet/ElementIcon';
import {
  KIND_LABEL,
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
      {typeof d.descricao === 'string' && d.descricao && <p className="comp-desc">{d.descricao}</p>}
      <div className="hint">
        {typeof d.custo === 'string' && d.custo ? `${d.custo} · ` : ''}
        {e.fonte}
        {e.pagina ? `, p. ${e.pagina}` : ''}
      </div>
    </div>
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
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const id = useId();

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      searchCompendium({
        kinds: [kind],
        q,
        tipo: kind === 'magia' ? tipo : undefined,
        tier: kind === 'magia' ? tier : undefined,
      })
        .then((r) => {
          if (!cancelled) {
            setResults(r);
            setError(null);
          }
        })
        .catch((e: Error) => !cancelled && setError(e.message));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [kind, q, tipo, tier]);

  return (
    <div className="comp-browser">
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
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        {kind === 'magia' && (
          <>
            <label className="label">
              Tipo
              <select className="input" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                <option value="">Todos</option>
                {SPELL_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="label">
              Tier
              <select className="input" value={tier} onChange={(e) => setTier(e.target.value)}>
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
                      {picked.includes(e.id) ? `${pickLabel} ✓` : pickLabel}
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
          {results.length === 60 && (
            <li className="hint">Mostrando 60. Refine a busca para ver outros.</li>
          )}
        </ul>
      )}
    </div>
  );
}
