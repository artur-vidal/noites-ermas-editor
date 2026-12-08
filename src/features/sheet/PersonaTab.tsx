import { useState } from 'react';
import { useSheetActions, useSheetSnapshot } from './context';
import { ComboField, NumberField, SelectField, TextArea, TextField } from './fields';
import { ElementIcon } from './ElementIcon';
import { RESISTANCE_ICONS, TYPE_ICONS } from './elements';
import { ImageDrop } from './ImageDrop';
import { PageHeader } from './PageHeader';
import {
  ARCANAS,
  classInfo,
  COMBAT_ATTRS,
  emptyPersona,
  emptySpell,
  PERSONA_TYPES,
  RESISTANCE_KEYS,
  RESISTANCE_VALUES,
  SOCIAL_SKILLS,
  type Persona,
} from './schema';

export function PersonaTab({ characterId }: { characterId: string }) {
  const { sheet } = useSheetSnapshot();
  const { set } = useSheetActions();
  const [selected, setSelected] = useState(0);
  const personas = sheet.personas;
  const active = sheet.ficha.personaAtiva;
  const current = Math.min(selected, Math.max(0, personas.length - 1));
  const cls = classInfo(sheet.ficha.identidade.classe);
  const overLimit = cls?.maxPersonas != null && personas.length > cls.maxPersonas;

  function add() {
    set(['personas'], [...personas, emptyPersona()]);
    setSelected(personas.length);
  }

  function remove(i: number) {
    const p = personas[i];
    if (
      !window.confirm(`Apagar a Persona "${p?.nome || `Persona ${i + 1}`}" e todas as suas magias?`)
    ) {
      return;
    }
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
  onActivate,
  onRemove,
}: {
  index: number;
  persona: Persona;
  characterId: string;
  isActive: boolean;
  onActivate: () => void;
  onRemove: () => void;
}) {
  const { set } = useSheetActions();
  const base = ['personas', String(index)];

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
            {PERSONA_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                className={`chip ${persona.tipos.includes(t) ? 'on' : ''}`}
                aria-pressed={persona.tipos.includes(t)}
                onClick={() => toggleType(t)}
              >
                <ElementIcon icon={TYPE_ICONS[t]} label={t} showLabel />
              </button>
            ))}
          </div>
          {persona.tipos.length > 3 && (
            <p className="hint warn-text">Mais de 3 Tipos (só Emergentes podem ter 4 no início).</p>
          )}
        </div>
        <TextArea path={[...base, 'habilidadeNatural']} label="Habilidade natural" rows={2} />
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

      <SpellsCard base={base} persona={persona} />

      <section className="card">
        <h2 className="card-title">Notas da Persona</h2>
        <TextArea path={[...base, 'notas']} srLabel="Notas da Persona" rows={4} />
      </section>
    </div>
  );
}

function SpellsCard({ base, persona }: { base: string[]; persona: Persona }) {
  const { set } = useSheetActions();
  const magias = persona.magias;

  function remove(i: number) {
    const m = magias[i];
    if (m?.nome && !window.confirm(`Remover a magia "${m.nome}"?`)) return;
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
      <h2 className="card-title">Magias</h2>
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
                  options={PERSONA_TYPES}
                  style={{ flex: '1 1 110px' }}
                />
                <TextField path={[...p, 'categoria']} label="Cat." style={{ flex: '1 1 110px' }} />
                <TextField path={[...p, 'alvo']} label="Alvo" style={{ flex: '1 1 110px' }} />
              </div>
              <TextArea path={[...p, 'efeito']} label="Efeito" rows={2} />
              <div className="spell-uses">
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
      <button
        type="button"
        className="btn-ghost add-btn"
        onClick={() => set([...base, 'magias'], [...magias, emptySpell()])}
      >
        + Adicionar magia
      </button>
    </section>
  );
}
