import { Link, useParams } from 'react-router';
import { Note } from '../../ui';
import { useDerived, useSheet } from './context';
import { ElementIcon } from './ElementIcon';
import { useSheetBase } from './sheetRoute';
import { RESISTANCE_ICONS, TYPE_ICONS } from './elements';
import { RESISTANCE_KEYS } from './schema';

/** The Persona in use, as a summary for the Combate tab's side column. */
export function ActivePersonaCard() {
  const sheet = useSheet();
  const { id } = useParams();
  const base = useSheetBase();
  const d = useDerived();
  const p = d.activePersonaIndex !== null ? sheet.personas[d.activePersonaIndex] : undefined;
  // Carta Q: the Sub Persona can lend up to 3 affinities to the Initial.
  const cs = sheet.ficha.classe;
  const subActive = d.classe.def?.key === 'carta-q' && cs.subPersona !== null;
  const subName = subActive ? sheet.personas[cs.subPersona!]?.nome : undefined;
  const res = (key: string) =>
    (subActive && cs.subBeneficio === 'afinidades' && cs.subAfinidades[key]) ||
    p?.resistencias[key as keyof typeof p.resistencias] ||
    '';
  const shown = RESISTANCE_KEYS.filter(({ key }) => res(key));

  return (
    <section className="combat-side-block" aria-labelledby="active-persona-title">
      <div className="combat-side-head">
        <h2 id="active-persona-title" className="eyebrow combat-side-title">
          Persona ativa
        </h2>
        <Link to={`${base}/${id}/persona`} className="small">
          Trocar
        </Link>
      </div>
      {!p ? (
        <Note tone="pencil">nenhuma Persona ativa</Note>
      ) : (
        <>
          <p className="active-persona-name">
            <span className="title">{p.nome || 'Sem nome'}</span>
            <span className="data sheet-muted">
              {p.arcana ? `${p.arcana} · ` : ''}Nv. {p.nivel ?? '—'}
              {p.pm !== null ? ` · ${p.pm} PM` : ''}
            </span>
          </p>
          {p.tipos.length > 0 && (
            <div className="type-list">
              {p.tipos.map((t) => (
                <ElementIcon key={t} icon={TYPE_ICONS[t]} label={t} showLabel />
              ))}
            </div>
          )}
          {subActive && (
            <p className="small sheet-muted">
              Sub Persona: {subName || '—'}
              {cs.subBeneficio === 'magias' &&
                cs.subMagias.length > 0 &&
                ` · magias: ${cs.subMagias.join(', ')}`}
            </p>
          )}
          {p.habilidadeNatural && (
            <p className="small sheet-muted">Hab. natural: {p.habilidadeNatural}</p>
          )}
          {shown.length > 0 ? (
            <div className="res-chips">
              {shown.map(({ key, label }) => {
                const v = res(key);
                return (
                  <span key={key} className={`res-chip res-chip-${v}`}>
                    <ElementIcon icon={RESISTANCE_ICONS[key]} label={label} />
                    {v}
                  </span>
                );
              })}
            </div>
          ) : (
            <Note tone="pencil">sem afinidades marcadas</Note>
          )}
        </>
      )}
    </section>
  );
}
