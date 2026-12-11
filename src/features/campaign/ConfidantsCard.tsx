import { Loading } from '../../ui';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../app/auth/context';
import { ARCANAS } from '../sheet/schema';
import {
  updateConfidant,
  useConfidants,
  type Confidant,
  type ConfidantChanges,
} from './confidants';

const SAVE_DELAY_MS = 500;

/**
 * Party-wide confidants. Read-only on the sheets; editable (`editable`) only on the GM's
 * Confidentes page. Every view updates live.
 */
export function ConfidantsCard({ editable = false }: { editable?: boolean }) {
  const { profile } = useAuth();
  const isGm = profile?.role === 'gm';
  const canEdit = editable && isGm;
  const { confidants, error } = useConfidants();
  const half = Math.ceil(ARCANAS.length / 2);
  const columns = [ARCANAS.slice(0, half), ARCANAS.slice(half)];

  return (
    <section className="card">
      <div>
        <h2 className="card-title">Confidentes</h2>
        <p className="hint">
          Um confidente por arcano, compartilhado por todo o grupo.
          {canEdit && ' Suas edições aparecem em todas as fichas.'}
          {!editable && !isGm && ' Só o mestre altera.'}
          {!editable && isGm && (
            <>
              {' '}
              <Link to="/mestre/confidentes">Editar no painel do mestre →</Link>
            </>
          )}
        </p>
      </div>
      {error && <p className="form-error">{error}</p>}
      {!confidants ? (
        <Loading />
      ) : (
        <div className="confidants">
          {columns.map((col, c) => (
            <table key={c} className="table">
              <thead>
                <tr>
                  <th>Arcano</th>
                  <th>Confidente</th>
                  <th>Rank</th>
                  <th aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {col.map((arcana, j) => {
                  const i = c * half + j;
                  const [num, name] = arcana.split(' · ');
                  const row = confidants.find((x) => x.arcana === i);
                  return (
                    <tr key={arcana}>
                      <th scope="row" className="arcana-cell">
                        <span className="arcana-num">{num}</span> {name}
                      </th>
                      {canEdit && row ? (
                        <GmCells row={row} arcanaName={name ?? arcana} />
                      ) : (
                        <>
                          <td className="ro-cell" aria-label={`Confidente de ${name}`}>
                            {row?.nome || '—'}
                          </td>
                          <td className="cell-num ro-cell" aria-label={`Rank de ${name}`}>
                            {row?.rank ?? '—'}
                          </td>
                        </>
                      )}
                      <td className="cf-bond" aria-hidden="true">
                        <span
                          className={`cf-bond-bar ${(row?.rank ?? 0) > 49 ? 'is-strong' : ''}`}
                          style={{ '--v': Math.min(1, (row?.rank ?? 0) / 99) } as CSSProperties}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}
        </div>
      )}
    </section>
  );
}

function parseRank(text: string): number | null | undefined {
  const t = text.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= 99 ? n : undefined;
}

/** Editable cells with a local draft, saved shortly after typing stops (or on blur). */
function GmCells({ row, arcanaName }: { row: Confidant; arcanaName: string }) {
  const [nome, setNome] = useState<string | null>(null);
  const [rank, setRank] = useState<string | null>(null);
  const [focused, setFocused] = useState<'nome' | 'rank' | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Changes not sent yet. Name and rank edits are merged so one never cancels the other.
  const pending = useRef<ConfidantChanges>({});

  const arcana = row.arcana; // fixed for this row (rows are keyed by Arcana)
  const flush = useCallback(() => {
    timer.current = null;
    const changes = pending.current;
    pending.current = {};
    if (Object.keys(changes).length === 0) return;
    updateConfidant(arcana, changes)
      .then(() => setFailed(null))
      .catch((e: Error) => {
        setFailed(e.message);
        // Show what the server really has.
        setNome(null);
        setRank(null);
      });
  }, [arcana]);

  // Send whatever is left when the table unmounts (e.g. switching tabs).
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      flush();
    },
    [flush],
  );

  function save(changes: ConfidantChanges, delay = SAVE_DELAY_MS) {
    pending.current = { ...pending.current, ...changes };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  }

  // Optimistic: after leaving a field its draft stays on screen until the server has the same
  // value (instead of flashing the old one while the save travels).
  if (focused !== 'nome' && nome !== null && nome === row.nome) setNome(null);
  if (focused !== 'rank' && rank !== null && parseRank(rank) === row.rank) setRank(null);

  return (
    <>
      <td>
        <input
          className="input"
          aria-label={`Confidente de ${arcanaName}`}
          value={nome ?? row.nome}
          maxLength={80}
          onFocus={() => {
            setFocused('nome');
            setNome(nome ?? row.nome);
          }}
          onChange={(e) => {
            setNome(e.target.value);
            save({ nome: e.target.value });
          }}
          onBlur={() => {
            setFocused(null);
            if (nome !== null && nome !== row.nome) save({ nome }, 0);
          }}
        />
        {failed && <p className="field-error">{failed}</p>}
      </td>
      <td className="cell-num">
        <input
          className="input num input-sm"
          inputMode="numeric"
          aria-label={`Rank de ${arcanaName}`}
          value={rank ?? (row.rank === null ? '' : String(row.rank))}
          onFocus={() => {
            setFocused('rank');
            setRank(rank ?? (row.rank === null ? '' : String(row.rank)));
          }}
          onChange={(e) => {
            setRank(e.target.value);
            const r = parseRank(e.target.value);
            if (r !== undefined) save({ rank: r });
          }}
          onBlur={() => {
            setFocused(null);
            // Invalid text (e.g. "abc") isn't saved: show the stored rank again.
            if (rank !== null && parseRank(rank) === undefined) setRank(null);
            else flush();
          }}
        />
      </td>
    </>
  );
}
