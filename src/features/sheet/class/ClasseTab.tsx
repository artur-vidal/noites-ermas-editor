import { memo } from 'react';
import type { SectionKind } from '../../../rules/classes';
import { Link } from 'react-router';
import { Card, EmptyState, Icon } from '../../../ui';
import { useDerived } from '../context';
import { ClassInfoCard, ClassUsesCard } from './ClassCards';
import {
  CartasMagiaSection,
  EssenciaSombraSection,
  FrenesiSection,
  PlumaSection,
  TrocaPontosSection,
} from './SectionsA';
import { BanqueteSection, BerserkSection, NaviSection, RealizacaoSection } from './SectionsB';
import {
  AtendenteSection,
  DesconvidadoSection,
  DevilSummonerSection,
  NahobinoSection,
  SubPersonaSection,
} from './SectionsC';
import './class.css';

const SECTION: Record<SectionKind, () => React.ReactNode> = {
  orguia: () => <FrenesiSection variant="orguia" />,
  monolitos: () => <FrenesiSection variant="monolitos" />,
  trocaPontos: () => <TrocaPontosSection />,
  cartasMagia: () => <CartasMagiaSection />,
  essenciaSombra: () => <EssenciaSombraSection />,
  pluma: () => <PlumaSection />,
  berserk: () => <BerserkSection />,
  banquete: () => <BanqueteSection />,
  realizacao: () => <RealizacaoSection />,
  navi: () => <NaviSection />,
  subPersona: () => <SubPersonaSection />,
  desconvidado: () => <DesconvidadoSection />,
  devilSummoner: () => <DevilSummonerSection />,
  atendente: () => <AtendenteSection />,
  nahobino: () => <NahobinoSection />,
};

/** Everything specific to the character's class. Shown only for classes with a definition. */
export const ClasseTab = memo(function ClasseTab() {
  const d = useDerived();
  const def = d.classe.def;
  if (!def) {
    return (
      <Card>
        <EmptyState icon="actions" title="Esta classe não tem recursos próprios na ficha.">
          Escolha a classe no cabeçalho da ficha.
        </EmptyState>
      </Card>
    );
  }
  const facts = [
    { n: d.classe.maxPersonas === null ? '∞' : d.classe.maxPersonas, label: 'Personas' },
    { n: d.classe.maxTypes, label: 'Tipos' },
    { n: d.classe.maxSpells, label: 'Magias' },
  ];
  const hasSide = def.uses.length + def.pools.length + def.info.length > 0;

  return (
    <Card>
      <div className="cls-layout">
        <div className="cls-main">
          <header className="cls-head">
            <div>
              <p className="eyebrow cls-eyebrow">{def.base ? 'Classe · variante' : 'Classe'}</p>
              <h2 className="display-l cls-name">{def.nome}</h2>
            </div>
            <dl className="cls-facts" aria-label="Limites da classe">
              {facts.map((f) => (
                <div key={f.label} className="cls-fact">
                  <dt>{f.label}</dt>
                  <dd>{f.n}</dd>
                </div>
              ))}
            </dl>
          </header>
          {def.sections.map((s) => (
            <div key={s} className="cls-section">
              {SECTION[s]()}
            </div>
          ))}
        </div>

        {hasSide && (
          <aside className="cls-side" aria-label="Usos e poderes">
            <ClassUsesCard def={def} />
            <ClassInfoCard def={def} />
            <Link to={`/classes/${encodeURIComponent(def.nome)}`} className="small cls-desc-link">
              Ver descrição da classe <Icon name="chevron-right" size={14} />
            </Link>
          </aside>
        )}
      </div>
    </Card>
  );
});
