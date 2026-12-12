import { EmptyState, Loading, Meter, SkeletonRows, Tip } from '../../ui';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../app/auth/context';
import { ARCANAS } from '../sheet/schema';
import { RANK_MAX, rankOf, useConfidants } from './confidants';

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

/**
 * The party's confidants with this character's bond, read-only (on the sheet). Only the GM
 * edits, on the GM page.
 */
export function ConfidantsCard({ characterId }: { characterId: string }) {
  const isGm = useAuth().profile?.role === 'gm';
  const { confidants, bonds, error } = useConfidants();
  const rows =
    confidants && bonds
      ? confidants.map((c) => ({ ...c, rank: rankOf(bonds, characterId, c.arcana) }))
      : null;

  return (
    <section className="card">
      <div>
        <h2 className="card-title card-title-tip">
          Confidentes
          <Tip label="Ajuda: sobre os vínculos">
            Os confidentes são do grupo todo, um por arcano; o vínculo é deste personagem. Só o
            mestre altera.
          </Tip>
        </h2>
        {isGm && (
          <p className="hint">
            <Link to="/mestre/confidentes">Editar no painel do mestre →</Link>
          </p>
        )}
      </div>
      {error && <p className="form-error">{error}</p>}
      {!rows ? (
        <Loading>
          <SkeletonRows rows={3} trail lines={1} />
        </Loading>
      ) : rows.length === 0 ? (
        <EmptyState icon="confidants" title="Nenhum confidente ainda." />
      ) : (
        <div className="cf-rows cf-rows-ro">
          <div className="cf-row cf-row-head">
            <span>arcano</span>
            <span>confidente</span>
            <span>vínculo</span>
          </div>
          {rows.map((row) => {
            const [num, name] = (ARCANAS[row.arcana] ?? '').split(' · ');
            return (
              <div key={row.id} className="cf-row">
                <span className="cf-arcana">
                  <span className="arcana-num">{num}</span> {name}
                </span>
                <span className="body-strong cf-ro-name" aria-label={`Confidente de ${name}`}>
                  {row.nome || '—'}
                </span>
                <span className="cf-ro-bond">
                  <span className="vg-sr" aria-label={`Rank de ${name}`}>
                    {row.rank}
                  </span>
                  <Meter label="Vínculo" value={row.rank} max={RANK_MAX} tone="glow" compact />
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
