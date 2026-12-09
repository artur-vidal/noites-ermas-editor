import { Link, useParams } from 'react-router';
import { useDerived, useField, useGmOnlyLock, useSheet } from './context';
import { EquipmentTools } from './EquipmentTools';
import { DerivedRow } from './DerivedRow';
import { explain, TIER_LABELS } from './derived';
import { CheckboxField, ComboField, NumberField, TextField } from './fields';
import { LevelUpNotice, RuleWarnings } from './LevelNotices';
import { PageHeader } from './PageHeader';
import { ARCANAS, COMBAT_ATTRS, SOCIAL_SKILLS } from './schema';
import { useGameLists } from '../campaign/gameListsContext';

export function FichaTab() {
  const gmOnly = useGmOnlyLock();
  const sheet = useSheet();
  const lists = useGameLists();
  const { id } = useParams();
  const d = useDerived();

  return (
    <>
      <PageHeader title="Ficha" hint="Tudo o que você usa à mesa durante uma sessão." />
      <LevelUpNotice d={d} seen={sheet.ficha.nivelVisto} />
      <RuleWarnings warnings={d.warnings} />

      <section className="card">
        <h2 className="card-title">Identidade</h2>
        <div className="row-wrap">
          <TextField
            path={['ficha', 'identidade', 'personagem']}
            label="Personagem"
            style={{ flex: '3 1 300px' }}
            inputClassName="input-lg input-strong"
          />
          <TextField
            path={['ficha', 'identidade', 'jogador']}
            label="Jogador"
            style={{ flex: '2 1 200px' }}
            inputClassName="input-lg"
          />
        </div>
        <div className="row-wrap">
          <ComboField
            path={['ficha', 'identidade', 'classe']}
            label="Classe"
            options={lists.classes.map((c) => c.name)}
            style={{ flex: '2 1 200px' }}
          />
          <ComboField
            path={['ficha', 'identidade', 'arcana']}
            label="Arcano"
            options={ARCANAS}
            style={{ flex: '2 1 200px' }}
          />
          <NumberField
            path={['ficha', 'identidade', 'nivel']}
            label="Nível"
            auto={d.levelFromExp}
            locked={gmOnly}
            style={{ flex: '0 1 110px' }}
          />
        </div>
      </section>

      <div className="cols">
        <div className="col col-main">
          <section className="card">
            <div>
              <h2 className="card-title">Combate</h2>
              <p className="hint">Base + bônus (buffs ativos) + Persona ativa = total.</p>
            </div>
            <div className="attr-grid">
              {COMBAT_ATTRS.map(({ key, label }) => {
                const a = d.attr[key];
                return (
                  <div key={key} className="attr">
                    <div className="attr-label">
                      {label} <span className="attr-key">{key}</span>
                    </div>
                    <div className="attr-total" aria-label={`${label} total`}>
                      {a.total}
                    </div>
                    <div className="attr-parts">
                      <NumberField
                        path={['ficha', 'combate', key, 'base']}
                        srLabel={`${label} base`}
                        placeholder="base"
                        inputClassName="input-sm"
                      />
                      <Link
                        to={`/ficha/${id}/combate`}
                        className={`attr-bonus ${a.buffs > 0 ? 'pos' : a.buffs < 0 ? 'neg' : ''}`}
                        aria-label={`${label} bônus`}
                        title="Soma dos buffs ativos. Clique para editar na aba Combate."
                      >
                        {a.buffs === 0 ? 'bônus' : a.buffs > 0 ? `+${a.buffs}` : a.buffs}
                      </Link>
                    </div>
                    {a.persona !== 0 && (
                      <div className="attr-persona">
                        {a.persona > 0 ? '+' : ''}
                        {a.persona} Persona
                      </div>
                    )}
                    {a.other !== 0 && (
                      <div className="attr-persona neg" title={explain(a.parts)}>
                        {a.other > 0 ? '+' : ''}
                        {a.other} efeitos
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <DerivedRow d={d} />

            <hr className="sep" />
            <h3 className="sub">Equipamento</h3>
            <EquipmentTools />
            <div className="stack">
              <div className="row-wrap">
                <TextField
                  path={['ficha', 'equipamento', 'arma', 'nome']}
                  label="Arma"
                  style={{ flex: '3 1 220px' }}
                />
                <TextField
                  path={['ficha', 'equipamento', 'arma', 'dano']}
                  label="Dano"
                  style={{ flex: '0 1 110px' }}
                />
                <TextField
                  path={['ficha', 'equipamento', 'arma', 'alcance']}
                  label="Alcance"
                  style={{ flex: '0 1 110px' }}
                />
              </div>
              <TextField path={['ficha', 'equipamento', 'arma', 'efeito']} label="Efeito" />
            </div>
            <hr className="sep" />
            <div className="stack">
              <div className="row-wrap">
                <TextField
                  path={['ficha', 'equipamento', 'armadura', 'nome']}
                  label="Armadura"
                  style={{ flex: '3 1 220px' }}
                />
                <TextField
                  path={['ficha', 'equipamento', 'armadura', 'reducao']}
                  label="Red. de dano"
                  style={{ flex: '0 1 130px' }}
                />
              </div>
              <TextField path={['ficha', 'equipamento', 'armadura', 'efeito']} label="Efeito" />
            </div>
            <hr className="sep" />
            <div className="stack">
              <TextField path={['ficha', 'equipamento', 'acessorio', 'nome']} label="Acessório" />
              <TextField path={['ficha', 'equipamento', 'acessorio', 'efeito']} label="Efeito" />
            </div>
          </section>

          <SocialCard />
        </div>

        <div className="col col-side">
          <section className={`card ${d.inDeathsDoor ? 'is-danger' : ''}`}>
            <h2 className="card-title">Vida e energia</h2>
            <div className="vital">
              <span className="label">Pontos de vida</span>
              <div className="vital-row">
                <NumberField
                  path={['ficha', 'vitais', 'pvAtual']}
                  srLabel="PV atuais"
                  inputClassName="input-lg"
                />
                <span className="vital-sep">/</span>
                <NumberField
                  path={['ficha', 'vitais', 'pvMax']}
                  srLabel="PV máximos"
                  auto={d.pvMaxAuto}
                  title={explain(d.pvMaxParts)}
                  inputClassName="input-lg"
                />
              </div>
              <StepButtons path={['ficha', 'vitais', 'pvAtual']} />
            </div>
            <div className="vital">
              <span className="label">Energia</span>
              <div className="vital-row">
                <NumberField
                  path={['ficha', 'vitais', 'energiaAtual']}
                  srLabel="Energia atual"
                  inputClassName="input-lg"
                />
                <span className="vital-sep">/</span>
                <NumberField
                  path={['ficha', 'vitais', 'energiaMax']}
                  srLabel="Energia máxima"
                  auto={d.energiaMaxAuto}
                  title={explain(d.energiaMaxParts)}
                  inputClassName="input-lg"
                />
              </div>
              <StepButtons path={['ficha', 'vitais', 'energiaAtual']} />
            </div>
            <div className="row-wrap">
              <NumberField
                path={['ficha', 'vitais', 'reducaoDano']}
                label="Red. de dano"
                style={{ flex: '1 1 90px' }}
              />
              <NumberField
                path={['ficha', 'vitais', 'cargasSorte']}
                label={`Cargas de Sorte`}
                placeholder={`/ ${d.attr.SOR.total}`}
                style={{ flex: '1 1 90px' }}
              />
            </div>
            {d.reducaoDanoParts.some((p) => p.source !== 'Ficha') && (
              <p className="hint">
                Redução de dano total: <strong>{d.reducaoDano}</strong> (
                {explain(d.reducaoDanoParts)})
              </p>
            )}
            {d.energyPenalty > 0 && (
              <p className="hint danger-text">
                Energia negativa: −{d.energyPenalty} VIT e −{d.energyPenalty} AGI
                {d.passedOut && '. VIT chegou a 0: desmaiado até o fim do combate.'}
              </p>
            )}
            <div>
              <span className="label">Marcadores · Portas da Morte</span>
              <div className="markers">
                {[0, 1, 2].map((i) => (
                  <CheckboxField
                    key={i}
                    path={['ficha', 'vitais', 'marcadores', String(i)]}
                    label={`${i + 1}`}
                  />
                ))}
              </div>
              {d.inDeathsDoor && (
                <p className="hint danger-text">
                  PV em 0 ou menos: Portas da Morte. Role 1d12; se for maior que sua VIT (
                  {d.attr.VIT.total}), perca um marcador.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function StepButtons({ path }: { path: string[] }) {
  const [value, setValue] = useField<number | null>(path);
  const step = (delta: number) => setValue((value ?? 0) + delta, 0);
  return (
    <div className="steps" aria-label="Ajuste rápido">
      {[-10, -5, -1].map((s) => (
        <button key={s} type="button" className="btn-ghost" onClick={() => step(s)}>
          {s}
        </button>
      ))}
      {[1, 5, 10].map((s) => (
        <button key={s} type="button" className="btn-ghost" onClick={() => step(s)}>
          +{s}
        </button>
      ))}
    </div>
  );
}

function SocialCard() {
  const d = useDerived();
  return (
    <section className="card">
      <div>
        <h2 className="card-title">Habilidades sociais</h2>
        <p className="hint">
          O Grau vem dos pontos (com a Persona ativa); buffs sociais somam Grau.
        </p>
      </div>
      <table className="table social-table">
        <thead>
          <tr>
            <th />
            <th>Pts.</th>
            <th>Grau</th>
            <th>Título</th>
          </tr>
        </thead>
        <tbody>
          {SOCIAL_SKILLS.map(({ key, label }) => {
            const s = d.social[key];
            return (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td className="cell-num">
                  <NumberField
                    path={['ficha', 'social', key, 'pontos']}
                    srLabel={`${label} pontos`}
                    inputClassName="input-sm"
                  />
                  {s.persona !== 0 && (
                    <span className="mini-bonus" title="Pontos da Persona ativa">
                      {s.persona > 0 ? '+' : ''}
                      {s.persona}
                    </span>
                  )}
                </td>
                <td className="cell-tier" aria-label={`${label} grau`}>
                  {TIER_LABELS[s.tier]}
                  {s.buffs !== 0 && (
                    <span
                      className={`tier-buff ${s.buffs < 0 ? 'neg' : ''}`}
                      title={`Grau ${TIER_LABELS[s.baseTier]} pelos pontos, ${s.buffs > 0 ? '+' : ''}${s.buffs} de buffs`}
                    >
                      {s.buffs > 0 ? '+' : ''}
                      {s.buffs}
                    </span>
                  )}
                </td>
                <td>
                  <TextField
                    path={['ficha', 'social', key, 'titulo']}
                    srLabel={`${label} título`}
                    auto={s.title}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
