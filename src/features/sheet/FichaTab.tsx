import { Link, useParams } from 'react-router';
import { useField, useSheetSnapshot } from './context';
import { derive, TIER_LABELS } from './derived';
import { CheckboxField, ComboField, NumberField, TextField } from './fields';
import { BuffsCard } from './BuffsCard';
import { PageHeader } from './PageHeader';
import { ARCANAS, CLASSES, COMBAT_ATTRS, RESISTANCE_KEYS, SOCIAL_SKILLS } from './schema';

export function FichaTab() {
  const { sheet } = useSheetSnapshot();
  const d = derive(sheet);

  return (
    <>
      <PageHeader title="Ficha" hint="Tudo o que você usa à mesa durante uma sessão." />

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
            options={CLASSES.map((c) => c.name)}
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
            style={{ flex: '0 1 100px' }}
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
                      <div
                        className={`attr-bonus ${a.buffs > 0 ? 'pos' : a.buffs < 0 ? 'neg' : ''}`}
                        aria-label={`${label} bônus`}
                        title="Soma dos buffs ativos (edite em Buffs e condições)"
                      >
                        {a.buffs === 0 ? 'bônus' : a.buffs > 0 ? `+${a.buffs}` : a.buffs}
                      </div>
                    </div>
                    {a.persona !== 0 && (
                      <div className="attr-persona">
                        {a.persona > 0 ? '+' : ''}
                        {a.persona} Persona
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="derived-row">
              <span>
                Acerto <strong>{d.attr.TEC.total}d6</strong>
              </span>
              <span>
                Esquiva <strong>{d.attr.AGI.total}d6</strong>
              </span>
              <span>
                Iniciativa <strong>1d12 + {d.iniciativa}</strong>
              </span>
              <span>
                Movimento <strong>{d.movimento}</strong>
              </span>
            </div>

            <hr className="sep" />
            <h3 className="sub">Equipamento</h3>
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
              <NumberField
                path={['ficha', 'vitais', 'pontosAspecto']}
                label="Pts. Aspecto"
                style={{ flex: '1 1 90px' }}
              />
            </div>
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

          <BuffsCard />

          <section className="card">
            <h2 className="card-title">Aspectos livres</h2>
            <div className="stack">
              {[0, 1, 2, 3].map((i) => (
                <TextField
                  key={i}
                  path={['ficha', 'aspectos', String(i)]}
                  srLabel={`Aspecto ${i + 1}`}
                  placeholder={`Aspecto ${i + 1}`}
                />
              ))}
            </div>
          </section>

          <ActivePersonaCard />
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
  const { sheet } = useSheetSnapshot();
  const d = derive(sheet);
  return (
    <section className="card">
      <div>
        <h2 className="card-title">Habilidades sociais</h2>
        <p className="hint">O Grau é calculado pelos pontos (incluindo buffs e a Persona ativa).</p>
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
                  {s.persona + s.buffs !== 0 && (
                    <span
                      className="mini-bonus"
                      title={`Persona ${s.persona >= 0 ? '+' : ''}${s.persona}, buffs ${s.buffs >= 0 ? '+' : ''}${s.buffs}`}
                    >
                      {s.persona + s.buffs > 0 ? '+' : ''}
                      {s.persona + s.buffs}
                    </span>
                  )}
                </td>
                <td className="cell-tier">{TIER_LABELS[s.tier]}</td>
                <td>
                  <TextField
                    path={['ficha', 'social', key, 'titulo']}
                    srLabel={`${label} título`}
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

function ActivePersonaCard() {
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
