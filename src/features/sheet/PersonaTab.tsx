import { CompendiumPicker } from '../compendium/CompendiumPicker';
import { spellsFor, toPersona, toSpell } from '../compendium/compendium';
import { useState } from 'react';
import {
  isBonusLevel,
  parseTier,
  PERSONA_LEVEL_BONUSES,
  personaWarnings,
} from '../../rules/persona';
import { useGameLists } from '../campaign/gameListsContext';
import { useDerived, useSheetActions, useSheet } from './context';
import { CheckboxField, ComboField, NumberField, SelectField, TextArea, TextField } from './fields';
import { ElementIcon } from './ElementIcon';
import { RESISTANCE_ICONS } from './elements';
import { ImageDrop } from './ImageDrop';
import { PageHeader } from './PageHeader';
import {
  ARCANAS,
  COMBAT_ATTRS,
  emptyPersona,
  emptySpell,
  RESISTANCE_KEYS,
  RESISTANCE_VALUES,
  SOCIAL_SKILLS,
  type Persona,
  type Spell,
} from './schema';
import { useConfirm } from '../../ui';

export function PersonaTab({ characterId }: { characterId: string }) {
  const confirm = useConfirm();
  const sheet = useSheet();
  const { set } = useSheetActions();
  const [selected, setSelected] = useState(0);
  const personas = sheet.personas;
  const active = sheet.ficha.personaAtiva;
  const current = Math.min(selected, Math.max(0, personas.length - 1));
  const lists = useGameLists();
  const d = useDerived();
  const listed = lists.all.classes.find((c) => c.name === sheet.ficha.identidade.classe) ?? null;
  const cls = listed
    ? { name: listed.name, maxPersonas: d.classe.def ? d.classe.maxPersonas : listed.maxPersonas }
    : null;
  const overLimit = cls?.maxPersonas != null && personas.length > cls.maxPersonas;

  function add() {
    set(['personas'], [...personas, emptyPersona()]);
    setSelected(personas.length);
  }

  async function remove(i: number) {
    const p = personas[i];
    const ok = await confirm({
      title: `Apagar a Persona "${p?.nome || `Persona ${i + 1}`}"?`,
      body: 'Todas as magias dela vão junto.',
      tone: 'danger',
      confirmLabel: 'Apagar',
    });
    if (!ok) return;
    set(
      ['personas'],
      personas.filter((_, j) => j !== i),
    );
    // Keep the active Persona pointing at the same one.
    if (active !== null) {
      if (active === i) set(['ficha', 'personaAtiva'], null);
      else if (active > i) set(['ficha', 'personaAtiva'], active - 1);
    }
    setSelected(Math.max(0, i - 1));
  }

  return (
    <>
      <PageHeader
        title="Persona"
        hint="Escolha uma Persona à esquerda para ver e editar seus dados."
      />
      <div className="persona-layout">
        <section className="card persona-list">
          <h2 className="card-title">Suas Personas</h2>
          <div className="stack-sm">
            {personas.map((p, i) => (
              <button
                key={i}
                type="button"
                className={`slot ${i === current ? 'on' : ''}`}
                aria-pressed={i === current}
                onClick={() => setSelected(i)}
              >
                <span className="slot-name">
                  {p.nome || `Persona ${i + 1}`}
                  {active === i && <span className="badge">Ativa</span>}
                  {p.inicial && <span className="badge badge-soft">Inicial</span>}
                </span>
                <span className="slot-meta">
                  {p.arcana ? (p.arcana.split(' · ')[1] ?? p.arcana) : 'Arcano —'} · Nv.{' '}
                  {p.nivel ?? '—'}
                </span>
              </button>
            ))}
          </div>
          <button type="button" className="btn-ghost add-btn" onClick={add}>
            + Adicionar Persona
          </button>
          <CompendiumPicker
            kinds={['persona']}
            label="Persona do compêndio"
            title="Adicionar Persona do compêndio"
            closeOnPick
            onPick={(e) => {
              if (e.kind !== 'persona') return;
              void spellsFor(e).then((spells) => {
                const p = toPersona(
                  e,
                  spells,
                  lists.types.map((t) => t.name),
                );
                set(['personas'], [...personas, p]);
                setSelected(personas.length);
              });
            }}
          />
          {cls && (
            <p className={`hint ${overLimit ? 'warn-text' : ''}`}>
              {cls.maxPersonas == null
                ? `${cls.name}: sem limite fixo de Personas.`
                : `${cls.name}: até ${cls.maxPersonas} Persona${cls.maxPersonas > 1 ? 's' : ''}.`}
              {overLimit && ' Você passou do limite da classe.'}
            </p>
          )}
        </section>

        {personas[current] ? (
          <PersonaEditor
            key={current}
            index={current}
            persona={personas[current]}
            characterId={characterId}
            isActive={active === current}
            className={sheet.ficha.identidade.classe}
            showInicial={d.classe.def?.key === 'desconvidado'}
            onActivate={() => set(['ficha', 'personaAtiva'], current)}
            onRemove={() => remove(current)}
          />
        ) : (
          <section className="card">
            <p className="hint">Nenhuma Persona. Adicione uma à esquerda.</p>
          </section>
        )}
      </div>
    </>
  );
}

function PersonaEditor({
  index,
  persona,
  characterId,
  isActive,
  className,
  showInicial,
  onActivate,
  onRemove,
}: {
  index: number;
  persona: Persona;
  characterId: string;
  isActive: boolean;
  className: string;
  showInicial: boolean;
  onActivate: () => void;
  onRemove: () => void;
}) {
  const { set } = useSheetActions();
  const base = ['personas', String(index)];

  const lists = useGameLists();
  const typeChoices = [
    ...lists.types,
    ...persona.tipos
      .filter((t) => !lists.types.some((x) => x.name === t))
      .map((t) => ({ key: t, name: t, icon: undefined, source: 'mesa' as const, hidden: true })),
  ];
  const warnings = personaWarnings(persona, className);
  const level = persona.nivel ?? 0;

  function toggleType(type: string) {
    const next = persona.tipos.includes(type)
      ? persona.tipos.filter((t) => t !== type)
      : [...persona.tipos, type];
    set([...base, 'tipos'], next);
  }

  return (
    <div className="stack-lg persona-editor">
      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Identidade</h2>
          <div className="row-actions">
            {isActive ? (
              <span className="badge badge-lg">Persona ativa</span>
            ) : (
              <button type="button" className="btn" onClick={onActivate}>
                Tornar ativa
              </button>
            )}
            <button type="button" className="btn-ghost danger" onClick={onRemove}>
              Apagar
            </button>
          </div>
        </div>
        <div className="persona-id">
          <ImageDrop
            characterId={characterId}
            path={[...base, 'arte']}
            name={`persona-${index}`}
            label="Arte da Persona"
            height={200}
          />
          <div className="stack">
            <div className="row-wrap">
              <TextField
                path={[...base, 'nome']}
                label="Nome"
                style={{ flex: '3 1 200px' }}
                inputClassName="input-strong"
              />
              <NumberField path={[...base, 'nivel']} label="Nível" style={{ flex: '0 1 90px' }} />
              <NumberField path={[...base, 'pm']} label="PM" style={{ flex: '0 1 90px' }} />
            </div>
            <div className="row-wrap">
              <ComboField
                path={[...base, 'arcana']}
                label="Arcano"
                options={ARCANAS}
                style={{ flex: '1 1 180px' }}
              />
              <TextField
                path={[...base, 'conviccao']}
                label="Convicção"
                style={{ flex: '1 1 180px' }}
              />
            </div>
          </div>
        </div>
        <div>
          <span className="label">Tipos</span>
          <div className="chips">
            {typeChoices.map((t) => (
              <button
                key={t.name}
                type="button"
                className={`chip ${persona.tipos.includes(t.name) ? 'on' : ''}`}
                aria-pressed={persona.tipos.includes(t.name)}
                onClick={() => toggleType(t.name)}
              >
                <ElementIcon icon={t.icon} label={t.name} showLabel />
              </button>
            ))}
          </div>
        </div>
        {showInicial && <CheckboxField path={[...base, 'inicial']} label="Persona Inicial" />}
        <TextArea path={[...base, 'habilidadeNatural']} label="Habilidade natural" rows={2} />
        <p className="hint">
          Cada nível da Persona dá +1 PM.
          {isBonusLevel(level)
            ? ` Nível ${level} é de bônus: escolha um — ${PERSONA_LEVEL_BONUSES.join('; ')}.`
            : ' A cada 3 níveis ela ganha também um bônus à escolha.'}
        </p>
        {warnings.length > 0 && (
          <ul className="warn-list" aria-label="Avisos da Persona">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Resistências</h2>
        <div className="res-edit-grid">
          {RESISTANCE_KEYS.map(({ key, label }) => (
            <SelectField
              key={key}
              path={[...base, 'resistencias', key]}
              label={<ElementIcon icon={RESISTANCE_ICONS[key]} label={label} showLabel />}
              options={RESISTANCE_VALUES.filter(Boolean)}
              className={`res-edit res-${persona.resistencias[key] || 'none'}`}
            />
          ))}
        </div>
      </section>

      <section className="card">
        <div>
          <h2 className="card-title">Bônus</h2>
          <p className="hint">
            Somados aos atributos do personagem enquanto esta Persona está ativa.
          </p>
        </div>
        <h3 className="sub">Combate</h3>
        <div className="bonus-grid">
          {COMBAT_ATTRS.map(({ key, label }) => (
            <NumberField
              key={key}
              path={[...base, 'bonusCombate', key]}
              label={`${label} ${key}`}
              inputClassName="input-sm"
            />
          ))}
        </div>
        <h3 className="sub">Social</h3>
        <div className="bonus-grid">
          {SOCIAL_SKILLS.map(({ key, label }) => (
            <NumberField
              key={key}
              path={[...base, 'bonusSocial', key]}
              label={label}
              inputClassName="input-sm"
            />
          ))}
        </div>
      </section>

      <SpellsCard base={base} magias={persona.magias} />

      <section className="card">
        <h2 className="card-title">Notas da Persona</h2>
        <TextArea path={[...base, 'notas']} srLabel="Notas da Persona" rows={4} />
      </section>
    </div>
  );
}

/** Spell list with Conjurar. `base` is the path of the object that holds `magias`. */
export function SpellsCard({
  base,
  magias,
  title = 'Magias',
}: {
  base: string[];
  magias: Spell[];
  title?: string;
}) {
  const confirm = useConfirm();
  const { set } = useSheetActions();
  const sheet = useSheet();
  const d = useDerived();
  const typeNames = useGameLists().types.map((t) => t.name);
  const [notice, setNotice] = useState<string | null>(null);

  /** Spend a use; with none left, cast by paying Energy equal to the spell's Grau. */
  async function cast(i: number) {
    const m = magias[i];
    if (!m) return;
    const name = m.nome || `Magia ${i + 1}`;
    if ((m.usosAtual ?? 0) > 0) {
      set([...base, 'magias', String(i), 'usosAtual'], (m.usosAtual ?? 0) - 1);
      setNotice(`${name}: 1 uso gasto.`);
      return;
    }
    const tier = parseTier(m.grau);
    if (tier === null) {
      setNotice(`${name}: sem usos, e o Grau não foi preenchido para calcular a Energia.`);
      return;
    }
    const energia = sheet.ficha.vitais.energiaAtual ?? d.energiaMax;
    const ok = await confirm({
      title: `${name} está sem usos.`,
      body: `Gastar ${tier} de Energia (${energia} → ${energia - tier})?`,
      confirmLabel: 'Gastar Energia',
    });
    if (!ok) return;
    set(['ficha', 'vitais', 'energiaAtual'], energia - tier);
    setNotice(`${name}: conjurada com ${tier} de Energia.`);
  }

  async function remove(i: number) {
    const m = magias[i];
    if (
      m?.nome &&
      !(await confirm({
        title: `Remover a magia "${m.nome}"?`,
        tone: 'danger',
        confirmLabel: 'Remover',
      }))
    )
      return;
    set(
      [...base, 'magias'],
      magias.filter((_, j) => j !== i),
    );
  }

  function use(i: number, delta: number) {
    const current = magias[i]?.usosAtual ?? 0;
    set([...base, 'magias', String(i), 'usosAtual'], Math.max(0, current + delta));
  }

  return (
    <section className="card">
      <div>
        <h2 className="card-title">{title}</h2>
        <p className="hint">Sem usos, conjurar custa Energia igual ao Grau da magia.</p>
      </div>
      {notice && (
        <p className="form-notice" role="status">
          {notice}
        </p>
      )}
      {magias.length === 0 && <p className="hint">Nenhuma magia ainda.</p>}
      <div className="spells">
        {magias.map((_, i) => {
          const p = [...base, 'magias', String(i)];
          return (
            <div key={i} className="spell">
              <div className="row-wrap">
                <TextField
                  path={[...p, 'nome']}
                  label={`Magia ${i + 1}`}
                  style={{ flex: '3 1 180px' }}
                  inputClassName="input-strong"
                />
                <TextField path={[...p, 'grau']} label="Grau" style={{ flex: '0 1 80px' }} />
                <button
                  type="button"
                  className="btn-ghost danger spell-remove"
                  aria-label={`Remover magia ${i + 1}`}
                  onClick={() => remove(i)}
                >
                  ✕
                </button>
              </div>
              <div className="row-wrap">
                <ComboField
                  path={[...p, 'tipo']}
                  label="Tipo"
                  options={typeNames}
                  style={{ flex: '1 1 110px' }}
                />
                <TextField path={[...p, 'categoria']} label="Cat." style={{ flex: '1 1 110px' }} />
                <TextField path={[...p, 'alvo']} label="Alvo" style={{ flex: '1 1 110px' }} />
              </div>
              <TextArea path={[...p, 'efeito']} label="Efeito" rows={2} />
              <div className="spell-uses">
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`Conjurar ${magias[i]?.nome || `magia ${i + 1}`}`}
                  onClick={() => cast(i)}
                >
                  Conjurar
                </button>
                <span className="label">Usos</span>
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label="Gastar um uso"
                  onClick={() => use(i, -1)}
                >
                  −
                </button>
                <NumberField
                  path={[...p, 'usosAtual']}
                  srLabel="Usos atuais"
                  inputClassName="input-sm"
                />
                <span className="vital-sep">/</span>
                <NumberField
                  path={[...p, 'usosMax']}
                  srLabel="Usos máximos"
                  inputClassName="input-sm"
                />
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label="Recuperar um uso"
                  onClick={() => use(i, 1)}
                >
                  +
                </button>
                <NumberField
                  path={[...p, 'reprimidas']}
                  label="Repr."
                  className="spell-repr"
                  inputClassName="input-sm"
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="comp-actions">
        <button
          type="button"
          className="btn-ghost add-btn"
          onClick={() => set([...base, 'magias'], [...magias, emptySpell()])}
        >
          + Adicionar magia
        </button>
        <CompendiumPicker
          kinds={['magia']}
          label="Magia do compêndio"
          title="Adicionar magia do compêndio"
          onPick={(e) => {
            if (e.kind !== 'magia') return;
            set([...base, 'magias'], [...magias, toSpell(e)]);
            setNotice(`${e.nome} adicionada.`);
          }}
        />
      </div>
    </section>
  );
}
