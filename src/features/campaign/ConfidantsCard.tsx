import { EmptyState, Loading, SkeletonRows } from '../../ui';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../app/auth/context';
import { ARCANAS } from '../sheet/schema';
import { RANK_MAX, useConfidants } from './confidants';

/** The small glowing ruler of a bond (0–99); brighter past half. */
export function BondRuler({ rank }: { rank: number }) {
  return (
    <span
      className={`cf-bond-bar ${rank > 49 ? 'is-strong' : ''}`}
      style={{ '--v': Math.min(1, rank / RANK_MAX) } as CSSProperties}
      aria-hidden="true"
    />
  );
}

/** One character's confidants, read-only (on the sheet). Only the GM edits, on the GM page. */
export function ConfidantsCard({ characterId }: { characterId: string }) {
  const isGm = useAuth().profile?.role === 'gm';
  const { confidants, error } = useConfidants();
  const rows = confidants?.filter((c) => c.character_id === characterId) ?? null;

  return (
    <section className="card">
      <div>
        <h2 className="card-title">Confidentes</h2>
        <p className="hint">
          Um confidente por arcano.
          {!isGm && ' Só o mestre altera.'}
          {isGm && (
            <>
              {' '}
              <Link to="/mestre/confidentes">Editar no painel do mestre →</Link>
            </>
          )}
        </p>
      </div>
      {error && <p className="form-error">{error}</p>}
      {!rows ? (
        <Loading>
          <SkeletonRows rows={3} trail lines={1} />
        </Loading>
      ) : rows.length === 0 ? (
        <EmptyState icon="confidants" title="Nenhum confidente ainda." />
      ) : (
        <table className="table cf-table">
          <thead>
            <tr>
              <th>Arcano</th>
              <th>Confidente</th>
              <th>Rank</th>
              <th aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const [num, name] = (ARCANAS[row.arcana] ?? '').split(' · ');
              return (
                <tr key={row.id}>
                  <th scope="row" className="arcana-cell">
                    <span className="arcana-num">{num}</span> {name}
                  </th>
                  <td className="ro-cell" aria-label={`Confidente de ${name}`}>
                    {row.nome || '—'}
                  </td>
                  <td className="cell-num ro-cell" aria-label={`Rank de ${name}`}>
                    {row.rank}
                  </td>
                  <td className="cf-bond">
                    <BondRuler rank={row.rank} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
