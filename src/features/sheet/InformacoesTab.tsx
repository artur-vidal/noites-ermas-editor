import { useState } from 'react';
import { useSheetActions, useSheetSnapshot } from './context';
import { NumberField, TextArea, TextField } from './fields';
import { PageHeader } from './PageHeader';
import { ARCANAS, BIO_SECTIONS, emptyItem, TALENT_LEVELS, WEEKDAYS } from './schema';

const SUBTABS = [
  { key: 'progresso', label: 'Progresso' },
  { key: 'inventario', label: 'Inventário' },
  { key: 'vinculos', label: 'Vínculos' },
  { key: 'biografia', label: 'Biografia' },
] as const;
type SubTab = (typeof SUBTABS)[number]['key'];

export function InformacoesTab() {
  const [tab, setTab] = useState<SubTab>('progresso');
  return (
    <>
      <PageHeader
        title="Informações"
        hint="Progresso, inventário, vínculos e a história do personagem."
      />
      <div className="tabs" role="tablist" aria-label="Seções de informações">
        {SUBTABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`tab ${tab === t.key ? 'on' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'progresso' && <Progresso />}
      {tab === 'inventario' && <Inventario />}
      {tab === 'vinculos' && <Vinculos />}
      {tab === 'biografia' && <Biografia />}
    </>
  );
}

const P = ['informacoes', 'progresso'];

function Progresso() {
  const { sheet } = useSheetSnapshot();
  const level = sheet.ficha.identidade.nivel ?? 1;
  return (
    <div className="cols">
      <div className="col col-main">
        <section className="card">
          <h2 className="card-title">Experiência</h2>
          <div className="row-wrap">
            <NumberField path={[...P, 'exp']} label="EXP" style={{ flex: '1 1 120px' }} />
            <NumberField
              path={[...P, 'pr']}
              label="PR (Pontos de Recurso)"
              style={{ flex: '1 1 120px' }}
            />
            <NumberField
              path={[...P, 'prPorBloco']}
              label="PR / Bloco"
              style={{ flex: '1 1 120px' }}
            />
          </div>
        </section>

        <section className="card">
          <div>
            <h2 className="card-title">Ocupação</h2>
            <p className="hint">Trabalho do personagem e blocos trabalhados na semana.</p>
          </div>
          <div className="row-wrap">
            <TextField
              path={[...P, 'trabalho']}
              label="Ocupação / Trabalho"
              style={{ flex: '2 1 220px' }}
            />
            <TextField path={[...P, 'pericia']} label="Perícia" style={{ flex: '1 1 160px' }} />
          </div>
          <div>
            <span className="label">Blocos trabalhados</span>
            <div className="week">
              {WEEKDAYS.map(({ key, label }) => (
                <NumberField
                  key={key}
                  path={[...P, 'blocos', key]}
                  label={label}
                  inputClassName="input-sm"
                />
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="col col-side">
        <section className="card">
          <div>
            <h2 className="card-title">Talentos</h2>
            <p className="hint">Um talento a cada dois níveis, mais os extras.</p>
          </div>
          <div className="stack">
            {TALENT_LEVELS.map((l) => (
              <div key={l} className={`talent ${l > level ? 'is-locked' : ''}`}>
                <span className="talent-level">Nv. {l}</span>
                <TextField path={[...P, 'talentos', String(l)]} srLabel={`Talento do nível ${l}`} />
              </div>
            ))}
            {sheet.informacoes.progresso.talentosExtras.map((_, i) => (
              <div key={`x${i}`} className="talent">
                <span className="talent-level">Extra</span>
                <TextField
                  path={[...P, 'talentosExtras', String(i)]}
                  srLabel={`Talento extra ${i + 1}`}
                />
              </div>
            ))}
            <AddButton
              label="Adicionar talento extra"
              onAdd={(set) =>
                set([...P, 'talentosExtras'], [...sheet.informacoes.progresso.talentosExtras, ''])
              }
            />
          </div>
        </section>
      </div>
    </div>
  );
}

function AddButton({
  label,
  onAdd,
}: {
  label: string;
  onAdd: (set: (path: string[], value: unknown) => void) => void;
}) {
  const { set } = useSheetActions();
  return (
    <button type="button" className="btn-ghost add-btn" onClick={() => onAdd((p, v) => set(p, v))}>
      + {label}
    </button>
  );
}

const I = ['informacoes', 'inventario'];

function Inventario() {
  const { sheet } = useSheetSnapshot();
  const { set } = useSheetActions();
  const itens = sheet.informacoes.inventario.itens;

  function remove(i: number) {
    const item = itens[i];
    if (item?.nome && !window.confirm(`Remover "${item.nome}" do inventário?`)) return;
    set(
      [...I, 'itens'],
      itens.filter((_, j) => j !== i),
    );
  }

  return (
    <div className="cols">
      <div className="col col-main">
        <section className="card">
          <h2 className="card-title">Itens</h2>
          {itens.length === 0 && <p className="hint">Nenhum item ainda.</p>}
          <div className="stack">
            {itens.map((_, i) => (
              <div key={i} className="item-row">
                <span className="item-index">{i + 1}</span>
                <TextField
                  path={[...I, 'itens', String(i), 'nome']}
                  srLabel={`Item ${i + 1}`}
                  placeholder="Nome / descrição"
                  style={{ flex: '1 1 auto' }}
                />
                <NumberField
                  path={[...I, 'itens', String(i), 'qtd']}
                  srLabel={`Quantidade do item ${i + 1}`}
                  placeholder="Qtd."
                  style={{ flex: '0 0 80px' }}
                />
                <button
                  type="button"
                  className="btn-ghost danger"
                  aria-label={`Remover item ${i + 1}`}
                  onClick={() => remove(i)}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <AddButton
            label="Adicionar item"
            onAdd={(s) => s([...I, 'itens'], [...itens, emptyItem()])}
          />
        </section>
        <section className="card">
          <h2 className="card-title">Notas</h2>
          <TextArea path={[...I, 'notas']} srLabel="Notas do inventário" rows={5} />
        </section>
      </div>
      <div className="col col-side">
        <section className="card">
          <div>
            <h2 className="card-title">Equipamento reserva</h2>
            <p className="hint">O equipamento principal fica na Ficha.</p>
          </div>
          <TextField path={[...I, 'armaSecundaria', 'nome']} label="Arma secundária" />
          <div className="row-wrap">
            <TextField
              path={[...I, 'armaSecundaria', 'dano']}
              label="Dano"
              style={{ flex: '1 1 90px' }}
            />
            <TextField
              path={[...I, 'armaSecundaria', 'alcance']}
              label="Alcance"
              style={{ flex: '1 1 90px' }}
            />
          </div>
          <TextField path={[...I, 'armaSecundaria', 'efeito']} label="Efeito" />
          <TextArea path={[...I, 'equipamentoDiverso']} label="Equipamento diverso" rows={4} />
        </section>
      </div>
    </div>
  );
}

const V = ['informacoes', 'vinculos'];

function Vinculos() {
  const half = Math.ceil(ARCANAS.length / 2);
  const columns = [ARCANAS.slice(0, half), ARCANAS.slice(half)];
  return (
    <>
      <section className="card">
        <div>
          <h2 className="card-title">Confidentes</h2>
          <p className="hint">Um confidente por arcano.</p>
        </div>
        <div className="confidants">
          {columns.map((col, c) => (
            <table key={c} className="table">
              <thead>
                <tr>
                  <th>Arcano</th>
                  <th>Confidente</th>
                  <th>Rank</th>
                </tr>
              </thead>
              <tbody>
                {col.map((arcana, j) => {
                  const i = c * half + j;
                  const [num, name] = arcana.split(' · ');
                  return (
                    <tr key={arcana}>
                      <th scope="row" className="arcana-cell">
                        <span className="arcana-num">{num}</span> {name}
                      </th>
                      <td>
                        <TextField
                          path={[...V, 'confidentes', String(i), 'nome']}
                          srLabel={`Confidente de ${name}`}
                        />
                      </td>
                      <td className="cell-num">
                        <NumberField
                          path={[...V, 'confidentes', String(i), 'rank']}
                          srLabel={`Rank de ${name}`}
                          inputClassName="input-sm"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}
        </div>
      </section>
      <section className="card">
        <h2 className="card-title">Relações</h2>
        <div className="row-wrap">
          <TextField
            path={[...V, 'relacionamento']}
            label="Relacionamento"
            style={{ flex: '1 1 240px' }}
          />
          <TextField path={[...V, 'fama']} label="Fama" style={{ flex: '1 1 240px' }} />
        </div>
        <div className="row-wrap">
          <TextArea path={[...V, 'aliados']} label="Aliados" style={{ flex: '1 1 240px' }} />
          <TextArea path={[...V, 'rivais']} label="Rivais" style={{ flex: '1 1 240px' }} />
        </div>
      </section>
    </>
  );
}

function Biografia() {
  return (
    <div className="bio-grid">
      {BIO_SECTIONS.map((section) => (
        <section key={section.title} className="card">
          <h2 className="card-title">{section.title}</h2>
          <div className="stack">
            {section.fields.map(([key, label]) => (
              <TextArea
                key={key}
                path={['informacoes', 'biografia', key]}
                label={label}
                rows={key.length > 0 && LONG_FIELDS.has(key) ? 3 : 1}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

const LONG_FIELDS = new Set([
  'experiencias',
  'eventos',
  'medos',
  'ambicao',
  'sonho',
  'filosofia',
  'roupas',
  'pais',
]);
