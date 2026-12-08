import type { SectionKind } from '../../../rules/classes';
import { useDerived } from '../context';
import { PageHeader } from '../PageHeader';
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
export function ClasseTab() {
  const d = useDerived();
  const def = d.classe.def;
  if (!def) {
    return (
      <>
        <PageHeader title="Classe" hint="Escolha a classe na Ficha." />
        <section className="card">
          <p className="hint">Esta classe não tem recursos próprios na ficha.</p>
        </section>
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={def.nome}
        hint={
          def.base
            ? 'Variante: segue a classe base com os poderes abaixo.'
            : 'Recursos e poderes da classe.'
        }
      />
      <div className="cols">
        <div className="col col-main">
          {def.sections.map((s) => (
            <div key={s} className="contents">
              {SECTION[s]()}
            </div>
          ))}
          {def.sections.length === 0 && <ClassInfoCard def={def} />}
        </div>
        <div className="col col-side">
          <ClassUsesCard def={def} />
          {def.sections.length > 0 && <ClassInfoCard def={def} />}
          <section className="card">
            <h2 className="card-title">Limites</h2>
            <dl className="summary">
              <dt>Personas</dt>
              <dd>
                {d.classe.maxPersonas === null ? 'sem limite' : `até ${d.classe.maxPersonas}`}
              </dd>
              <dt>Tipos</dt>
              <dd>até {d.classe.maxTypes} na criação</dd>
              <dt>Magias</dt>
              <dd>até {d.classe.maxSpells} por deck</dd>
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}
