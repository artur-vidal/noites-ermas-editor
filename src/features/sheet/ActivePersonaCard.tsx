import { Link, useParams } from 'react-router';
import { useSheetSnapshot } from './context';
import { derive } from './derived';
import { RESISTANCE_KEYS } from './schema';

export function ActivePersonaCard() {
  const { sheet } = useSheetSnapshot();
  const { id } = useParams();
  const d = derive(sheet);
  const p = d.activePersonaIndex !== null ? sheet.personas[d.activePersonaIndex] : undefined;

  return (
    <section className="card">
      <div>
        <h2 className="card-title">Persona ativa</h2>
        <p className="hint">
          Resumo da Persona em uso. <Link to={`/ficha/${id}/persona`}>Editar Persona →</Link>
        </p>
      </div>
      {!p ? (
        <p className="hint">Nenhuma Persona ativa.</p>
      ) : (
        <>
          <dl className="summary">
            <dt>Nome</dt>
            <dd>{p.nome || '—'}</dd>
            <dt>Arcano</dt>
            <dd>{p.arcana || '—'}</dd>
            <dt>Nv.</dt>
            <dd>{p.nivel ?? '—'}</dd>
            <dt>PM</dt>
            <dd>{p.pm ?? '—'}</dd>
            <dt>Tipos</dt>
            <dd>{p.tipos.join(', ') || '—'}</dd>
            <dt>Hab. natural</dt>
            <dd>{p.habilidadeNatural || '—'}</dd>
          </dl>
          <div className="res-grid">
            {RESISTANCE_KEYS.map(({ key, label }) => (
              <div key={key} className={`res res-${p.resistencias[key] || 'none'}`}>
                <span>{label}</span>
                <strong>{p.resistencias[key] || '—'}</strong>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
