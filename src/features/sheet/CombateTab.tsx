import { memo } from 'react';
import { Card, Tip } from '../../ui';
import { useAnimatedNumber } from '../../ui/motion';
import { useGameLists } from '../campaign/gameListsContext';
import { ActivePersonaCard } from './ActivePersonaCard';
import { BuffsCard } from './BuffsCard';
import { useDerived } from './context';
import { DerivedRow } from './DerivedRow';
import { explain, TIER_LABELS, type Derived } from './derived';
import { TextArea } from './fields';
import { COMBAT_ATTRS, SOCIAL_SKILLS, type CombatAttr } from './schema';
import { StatusCard } from './StatusCard';

/** Everything that changes turn to turn: conditions, buffs, totals, rolls, the active Persona. */
export const CombateTab = memo(function CombateTab() {
  const d = useDerived();
  const lists = useGameLists();

  return (
    <Card>
      <div className="combat-layout">
        <div className="combat-main">
          <StatusCard defs={lists.statuses} danoPorTurno={d.danoPorTurno} />
          <BuffsCard />
          <TextArea path={['ficha', 'condicoes']} label="Notas de combate" rows={3} />
        </div>

        <aside className="combat-side" aria-label="Resumo de combate">
          <section className="combat-side-block">
            <h2 className="eyebrow combat-side-title">
              Totais
              <Tip label="Ajuda: totais">Com buffs e a Persona ativa somados.</Tip>
            </h2>
            <div className="combat-totals">
              {COMBAT_ATTRS.map(({ key }) => (
                <TotalBox key={key} attr={key} d={d} />
              ))}
            </div>
            <p className="small combat-social">
              {SOCIAL_SKILLS.map(({ key, label }) => (
                <span key={key}>
                  {label} <strong>{TIER_LABELS[d.social[key].tier]}</strong>
                </span>
              ))}
            </p>
          </section>

          <section className="combat-side-block">
            <h2 className="eyebrow combat-side-title">Rolar</h2>
            <DerivedRow d={d} />
            <p className="small combat-social">
              Movimento <strong>{d.movimento}</strong>
            </p>
          </section>

          <ActivePersonaCard />
        </aside>
      </div>
    </Card>
  );
});

function TotalBox({ attr, d }: { attr: CombatAttr; d: Derived }) {
  const a = d.attr[attr];
  const total = useAnimatedNumber(a.total);
  const mood = a.buffs > 0 ? 'is-up' : a.buffs < 0 ? 'is-down' : '';
  return (
    <div className={`total-box ${mood}`} aria-label={`Total ${attr}`} title={explain(a.parts)}>
      <span className="total-box-key">{attr}</span>
      <b>{total}</b>
      {a.buffs !== 0 && (
        <i>
          {a.buffs > 0 ? '+' : ''}
          {a.buffs}
        </i>
      )}
    </div>
  );
}
