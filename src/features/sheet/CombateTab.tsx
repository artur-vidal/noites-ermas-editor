import { ActivePersonaCard } from './ActivePersonaCard';
import { BuffsCard } from './BuffsCard';
import { StatusCard } from './StatusCard';
import { useGameLists } from '../campaign/gameListsContext';
import { useDerived } from './context';
import { DerivedRow } from './DerivedRow';
import { TIER_LABELS } from './derived';
import { PageHeader } from './PageHeader';
import { COMBAT_ATTRS, SOCIAL_SKILLS } from './schema';

/** Everything that changes turn to turn. Future home of initiative, rounds and rolls. */
export function CombateTab() {
  const d = useDerived();
  const lists = useGameLists();

  return (
    <>
      <PageHeader title="Combate" hint="Condições, buffs ativos e a Persona em uso." />
      <div className="cols">
        <div className="col col-main">
          <StatusCard defs={lists.statuses} danoPorTurno={d.danoPorTurno} />
          <BuffsCard />
        </div>
        <div className="col col-side">
          <section className="card">
            <div>
              <h2 className="card-title">Totais</h2>
              <p className="hint">Com buffs e Persona ativa.</p>
            </div>
            <div className="totals-grid">
              {COMBAT_ATTRS.map(({ key }) => {
                const a = d.attr[key];
                return (
                  <div key={key} className="total" aria-label={`Total ${key}`}>
                    <span className="attr-key">{key}</span>
                    <strong>{a.total}</strong>
                    {a.buffs !== 0 && (
                      <span className={`tier-buff ${a.buffs < 0 ? 'neg' : ''}`}>
                        {a.buffs > 0 ? '+' : ''}
                        {a.buffs}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <DerivedRow d={d} />
            <div className="derived-row">
              {SOCIAL_SKILLS.map(({ key, label }) => (
                <span key={key}>
                  {label} <strong>{TIER_LABELS[d.social[key].tier]}</strong>
                </span>
              ))}
            </div>
          </section>
          <ActivePersonaCard />
        </div>
      </div>
    </>
  );
}
