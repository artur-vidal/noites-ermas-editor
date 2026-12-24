import { CompendiumPicker } from '../compendium/CompendiumPicker';
import { toItem, toWeapon } from '../compendium/compendium';
import { memo, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { ConfidantsCard } from '../campaign/ConfidantsCard';
import { useDerived, useIsNpcSheet, useSheetActions, useSheet, useGmOnlyLock } from './context';
import { FEAT_LEVELS } from '../../rules/tables';
import { NumberField, SelectField, TextArea, TextField } from './fields';
import { BIO_SECTIONS, SOCIAL_SKILLS, emptyItem, WEEKDAYS } from './schema';
import { Button, Card, SubTabs, useConfirm } from '../../ui';
import { useAuth } from '../../app/auth/context';
import { SocialActivities } from './SocialActivities';

const SUBTABS = [
  { key: 'progresso', label: 'Progresso' },
  { key: 'inventario', label: 'Inventário' },
  { key: 'vinculos', label: 'Vínculos' },
  { key: 'biografia', label: 'Biografia' },
] as const;
type SubTab = (typeof SUBTABS)[number]['key'] | 'atividades';

export const InformacoesTab = memo(function InformacoesTab() {
  const [tab, setTab] = useState<SubTab>('progresso');
  const isGm = useAuth().profile?.role === 'gm';
  const { id } = useParams();
  // The GM also gets the social activity log (players never see it).
  const items = useMemo(
    () => [
      ...SUBTABS.map((t) => ({ id: t.key, label: t.label })),
      ...(isGm ? [{ id: 'atividades', label: 'Atividades' }] : []),
    ],
    [isGm],
  );
  // NPC sheets keep only the biography (the GM's notes sit under the sheet).
  if (useIsNpcSheet()) {
    return (
      <Card>
        <div className="info-body">
          <Biografia />
        </div>
      </Card>
    );
  }
  return (
    <Card>
      <SubTabs
        items={items}
        value={tab}
        onChange={(t) => setTab(t as SubTab)}
        label="Seções de informações"
      />
      <div key={tab} className="info-body">
        {tab === 'progresso' && <Progresso />}
        {tab === 'inventario' && <Inventario />}
        {tab === 'vinculos' && <Vinculos />}
        {tab === 'biografia' && <Biografia />}
        {tab === 'atividades' && isGm && id && <SocialActivities characterId={id} />}
      </div>
    </Card>
  );
});

const P = ['informacoes', 'progresso'];

const fmtPR = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function Progresso() {
  const gmOnly = useGmOnlyLock();
  const sheet = useSheet();
  const d = useDerived();
  const level = d.level;
  const w = d.work;
  return (
    <div className="cols">
      <div className="col col-main">
        <section className="card">
          <h2 className="card-title">Experiência</h2>
          <div className="row-wrap">
            <NumberField
              path={[...P, 'exp']}
              label="EXP"
              style={{ flex: '1 1 120px' }}
              locked={gmOnly}
            />
            <NumberField
              path={[...P, 'pr']}
              label="PR (Pontos de Recurso)"
              style={{ flex: '1 1 120px' }}
              locked={gmOnly}
            />
          </div>
          <p className="hint">
            Nível {level}
            {d.levelIsManual && ' (definido à mão)'}
            {d.nextLevelExp !== null
              ? ` · próximo nível com ${d.nextLevelExp.toLocaleString('pt-BR')} EXP`
              : ' · nível máximo'}
          </p>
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
            <SelectField
              path={[...P, 'pericia']}
              label="Perícia (Habilidade Social)"
              options={SOCIAL_SKILLS.map((s) => ({ value: s.key, label: s.label }))}
              style={{ flex: '1 1 160px' }}
            />
            <NumberField
              path={[...P, 'prPorBloco']}
              label="PR / Bloco"
              auto={w.rateAuto ?? undefined}
              style={{ flex: '0 1 110px' }}
              locked={gmOnly}
            />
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
          <div className="income">
            {w.weekly !== null && (
              <p>
                Renda da semana: <strong>{fmtPR(w.weekly)} PR</strong> ({w.blocks} bloco(s) ×{' '}
                {fmtPR(w.rate ?? 0)})
              </p>
            )}
            {w.welfare !== null && (
              <p>
                Sem trabalho: Bolsa Acadêmica de <strong>{fmtPR(w.welfare)} PR/semana</strong>{' '}
                (Graus de Conhecimento + Disciplina)
              </p>
            )}
            {w.skill === null && sheet.informacoes.progresso.trabalho.trim() !== '' && (
              <p className="hint">Escolha a perícia do trabalho para calcular o PR por bloco.</p>
            )}
            {w.warnings.map((x) => (
              <p key={x} className="hint warn-text">
                {x}
              </p>
            ))}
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
            {FEAT_LEVELS.map((l) => (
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
    <Button variant="secondary" size="sm" icon="plus" onClick={() => onAdd((p, v) => set(p, v))}>
      {label}
    </Button>
  );
}

const I = ['informacoes', 'inventario'];

function Inventario() {
  const confirm = useConfirm();
  const sheet = useSheet();
  const { set } = useSheetActions();
  const itens = sheet.informacoes.inventario.itens;

  async function remove(i: number) {
    const item = itens[i];
    if (
      item?.nome &&
      !(await confirm({
        title: `Remover "${item.nome}" do inventário?`,
        tone: 'danger',
        confirmLabel: 'Remover',
      }))
    )
      return;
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
                <div className="item-text">
                  <TextField
                    path={[...I, 'itens', String(i), 'nome']}
                    srLabel={`Item ${i + 1}`}
                    placeholder="Nome / descrição"
                  />
                  <TextField
                    path={[...I, 'itens', String(i), 'efeito']}
                    srLabel={`Efeito do item ${i + 1}`}
                    placeholder="Efeito"
                    inputClassName="input-sm-text"
                  />
                </div>
                <NumberField
                  path={[...I, 'itens', String(i), 'qtd']}
                  srLabel={`Quantidade do item ${i + 1}`}
                  placeholder="Qtd."
                  style={{ flex: '0 0 80px' }}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  icon="trash"
                  aria-label={`Remover item ${i + 1}`}
                  onClick={() => remove(i)}
                />
              </div>
            ))}
          </div>
          <div className="comp-actions">
            <AddButton
              label="Adicionar item"
              onAdd={(s) => s([...I, 'itens'], [...itens, emptyItem()])}
            />
            <CompendiumPicker
              kinds={['item', 'acessorio', 'arma', 'armadura']}
              label="Item do compêndio"
              title="Adicionar ao inventário"
              onPick={(e) => set([...I, 'itens'], [...itens, toItem(e)])}
            />
          </div>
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
          <CompendiumPicker
            kinds={['arma']}
            label="Arma secundária"
            title="Arma secundária do compêndio"
            pickLabel="Escolher"
            closeOnPick
            onPick={(e) => e.kind === 'arma' && set([...I, 'armaSecundaria'], toWeapon(e))}
          />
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
  return (
    <>
      <ConfidantsCard />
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
