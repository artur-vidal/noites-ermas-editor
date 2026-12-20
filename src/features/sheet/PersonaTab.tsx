import { CompendiumPicker } from '../compendium/CompendiumPicker';
import { spellsFor, toPersona, toSpell } from '../compendium/compendium';
import { memo, useRef, useState } from 'react';
import {
  isBonusLevel,
  parseTier,
  PERSONA_LEVEL_BONUSES,
  personaWarnings,
} from '../../rules/persona';
import { useGameLists } from '../campaign/gameListsContext';
import { useDerived, useIsNpcSheet, useSheetActions, useSheet } from './context';
import { CheckboxField, ComboField, NumberField, SelectField, TextArea, TextField } from './fields';
import { ElementIcon } from './ElementIcon';
import { RESISTANCE_ICONS } from './elements';
import { ImageDrop } from './ImageDrop';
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
import { Button, Card, EmptyState, Icon, Note, Stamp, Tip, useConfirm } from '../../ui';
import { useFlipChildren } from '../../ui/motion';

export const PersonaTab = memo(function PersonaTab({ characterId }: { characterId: string }) {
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
    <Card>
      <div className="pz-layout">
        <section className="pz-list" aria-label="Suas Personas">
          <p className="eyebrow pz-count">
            {cls?.maxPersonas != null
              ? `${personas.length} de ${cls.maxPersonas} Personas`
              : `${personas.length} ${personas.length === 1 ? 'Persona' : 'Personas'}`}
          </p>
          <div className="pz-slots">
            {personas.map((p, i) => (
              <button
                key={i}
                type="button"
                className={`pz-slot ${i === current ? 'is-on' : ''}`}
                aria-pressed={i === current}
                onClick={() => setSelected(i)}
              >
                <span className="pz-slot-name">
                  <span>{p.nome || `Persona ${i + 1}`}</span>
                  {active === i && <Stamp tone="glow">Ativa</Stamp>}
                  {p.inicial && <Stamp>Inicial</Stamp>}
                </span>
                <span className="data pz-slot-meta">
                  {p.arcana ? (p.arcana.split(' · ')[1] ?? p.arcana) : 'Arcano —'} · Nv.{' '}
                  {p.nivel ?? '—'}
                </span>
              </button>
            ))}
          </div>
          <div className="pz-list-actions">
            <Button variant="secondary" size="sm" icon="plus" onClick={add}>
              Adicionar Persona
            </Button>
            <CompendiumPicker
              kinds={['persona']}
              label="Persona do compêndio"
              title="Adicionar Persona do compêndio"
              className="vg-btn vg-btn-ghost vg-btn-sm"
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
          </div>
          {cls && (
            <p className={`small ${overLimit ? 'is-blood' : 'sheet-muted'}`}>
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
          <div className="pz-editor">
            <EmptyState icon="persona" title="Nenhuma Persona ainda.">
              Adicione uma à esquerda, ou traga do compêndio.
            </EmptyState>
          </div>
        )}
      </div>
    </Card>
  );
});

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
    <div className="pz-editor">
      <section className="pz-id" aria-label="Identidade">
        <div className="pz-art">
          <ImageDrop
            characterId={characterId}
            path={[...base, 'arte']}
            name={`persona-${index}`}
            label="Arte da Persona"
            height={210}
          />
        </div>
        <div className="pz-id-fields">
          <div className="pz-name-row">
            <TextField
              path={[...base, 'nome']}
              label="Nome"
              className="pz-name"
              inputClassName="title"
            />
            <div className="pz-id-actions">
              {isActive ? (
                <Stamp tone="glow">Persona ativa</Stamp>
              ) : (
                <Button size="sm" icon="persona" onClick={onActivate}>
                  Tornar ativa
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                aria-label={`Apagar ${persona.nome || `Persona ${index + 1}`}`}
                onClick={onRemove}
              />
            </div>
          </div>
          <div className="pz-row">
            <NumberField path={[...base, 'nivel']} label="Nível" />
            <NumberField path={[...base, 'pm']} label="PM" />
            {showInicial && <CheckboxField path={[...base, 'inicial']} label="Persona Inicial" />}
          </div>
          <div className="pz-row pz-row-wide">
            <ComboField path={[...base, 'arcana']} label="Arcano" options={ARCANAS} />
            <TextField path={[...base, 'conviccao']} label="Convicção" />
          </div>
          <div className="pz-types-block">
            <span className="pz-label-row">
              <span className="vg-field-label">Tipos</span>
              <Tip label="Ajuda: níveis da Persona">
                Cada nível da Persona dá +1 PM.
                {isBonusLevel(level)
                  ? ` Nível ${level} é de bônus: escolha um — ${PERSONA_LEVEL_BONUSES.join('; ')}.`
                  : ' A cada 3 níveis ela ganha também um bônus à escolha.'}
              </Tip>
            </span>
            <div className="pz-types">
              {typeChoices.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  className={`pz-type ${persona.tipos.includes(t.name) ? 'is-on' : ''}`}
                  aria-pressed={persona.tipos.includes(t.name)}
                  onClick={() => toggleType(t.name)}
                >
                  <ElementIcon icon={t.icon} label={t.name} showLabel />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {warnings.length > 0 && (
        <ul className="sheet-warnings pz-warnings" aria-label="Avisos da Persona">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <TextArea path={[...base, 'habilidadeNatural']} label="Habilidade natural" rows={2} />

      <section className="pz-section" aria-labelledby={`res-${index}`}>
        <h3 id={`res-${index}`} className="heading sheet-h">
          Resistências
        </h3>
        <div className="pz-res-grid">
          {RESISTANCE_KEYS.map(({ key, label }) => (
            <SelectField
              key={key}
              path={[...base, 'resistencias', key]}
              label={<ElementIcon icon={RESISTANCE_ICONS[key]} label={label} showLabel />}
              options={RESISTANCE_VALUES.filter(Boolean)}
              className={`pz-res pz-res-${persona.resistencias[key] || 'none'}`}
            />
          ))}
        </div>
      </section>

      <section className="pz-section" aria-labelledby={`bonus-${index}`}>
        <h3 id={`bonus-${index}`} className="heading sheet-h pz-label-row">
          Bônus
          <Tip label="Ajuda: bônus da Persona">
            Somados aos atributos do personagem enquanto esta Persona está ativa.
          </Tip>
        </h3>
        <div className="pz-bonus">
          <div className="pz-bonus-box">
            <p className="eyebrow pz-bonus-title">
              <Icon name="combat" size={16} />
              Combate
            </p>
            <div className="pz-bonus-fields">
              {COMBAT_ATTRS.map(({ key, label }) => (
                <NumberField
                  key={key}
                  path={[...base, 'bonusCombate', key]}
                  label={`${label} ${key}`}
                  inputClassName="input-sm"
                />
              ))}
            </div>
          </div>
          <div className="pz-bonus-box">
            <p className="eyebrow pz-bonus-title">
              <Icon name="confidants" size={16} />
              Social
            </p>
            <div className="pz-bonus-fields">
              {SOCIAL_SKILLS.map(({ key, label }) => (
                <NumberField
                  key={key}
                  path={[...base, 'bonusSocial', key]}
                  label={label}
                  inputClassName="input-sm"
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <SpellsCard base={base} magias={persona.magias} />

      <TextArea
        path={[...base, 'notas']}
        label="Notas da Persona"
        rows={3}
        placeholder="Fusões planejadas, magias que quer aprender…"
      />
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
  const types = useGameLists().types;
  const typeNames = types.map((t) => t.name);
  const deckRef = useRef<HTMLDivElement>(null);
  useFlipChildren(deckRef);
  const [notice, setNotice] = useState<string | null>(null);
  const npc = useIsNpcSheet();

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
    // NPC sheets have no Energia: the GM just casts.
    if (npc) {
      setNotice(`${name}: sem usos.`);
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

  const typeIcon = (name: string) => types.find((t) => t.name === name)?.icon;
  return (
    <section className="pz-section sp-deck" aria-label={title}>
      <div className="sp-head">
        <div>
          <p className="eyebrow sheet-muted">Deck · {magias.length}</p>
          <h3 className="heading sheet-h pz-label-row">
            {title}
            {!npc && (
              <Tip label="Ajuda: conjurar">
                Sem usos, conjurar custa Energia igual ao Grau da magia.
              </Tip>
            )}
          </h3>
        </div>
        <div className="sp-head-actions">
          <CompendiumPicker
            kinds={['magia']}
            label="Magia do compêndio"
            title="Adicionar magia do compêndio"
            className="vg-btn vg-btn-ghost vg-btn-sm"
            onPick={(e) => {
              if (e.kind !== 'magia') return;
              set([...base, 'magias'], [...magias, toSpell(e)]);
              setNotice(`${e.nome} adicionada.`);
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            icon="plus"
            onClick={() => set([...base, 'magias'], [...magias, emptySpell()])}
          >
            Adicionar magia
          </Button>
        </div>
      </div>
      {notice && (
        <p className="sp-notice" role="status">
          <Note tone="glow" write key={notice}>
            {notice}
          </Note>
        </p>
      )}
      {magias.length === 0 && <Note tone="pencil">nenhuma magia ainda</Note>}
      <div ref={deckRef} className="sp-list">
        {magias.map((m, i) => {
          const p = [...base, 'magias', String(i)];
          const usos = m.usosAtual ?? 0;
          return (
            <article key={i} className={`sp-card ${usos === 0 ? 'is-spent' : ''}`}>
              <div className="sp-main">
                <div className="sp-title">
                  {m.tipo && (
                    <span className="sp-type">
                      <ElementIcon icon={typeIcon(m.tipo)} label={m.tipo} />
                    </span>
                  )}
                  <TextField
                    path={[...p, 'nome']}
                    srLabel={`Magia ${i + 1}`}
                    placeholder={`Magia ${i + 1}`}
                    className="sp-name"
                    inputClassName="title"
                  />
                </div>
                <div className="sp-meta">
                  <TextField path={[...p, 'grau']} label="Grau" />
                  <ComboField path={[...p, 'tipo']} label="Tipo" options={typeNames} />
                  <TextField path={[...p, 'categoria']} label="Cat." />
                  <TextField path={[...p, 'alvo']} label="Alvo" />
                </div>
                <TextArea path={[...p, 'efeito']} label="Efeito" rows={2} />
              </div>
              <div className="sp-act">
                <Button
                  size="sm"
                  icon="actions"
                  aria-label={`Conjurar ${m.nome || `magia ${i + 1}`}`}
                  onClick={() => cast(i)}
                >
                  Conjurar
                </Button>
                <div className="sp-uses" role="group" aria-label="Usos">
                  <span className="vg-field-label">usos</span>
                  <button
                    type="button"
                    className="step"
                    aria-label="Gastar um uso"
                    onClick={() => use(i, -1)}
                  >
                    −
                  </button>
                  <NumberField
                    path={[...p, 'usosAtual']}
                    srLabel="Usos atuais"
                    inputClassName="input-xs"
                  />
                  <span className="vital-sep">/</span>
                  <NumberField
                    path={[...p, 'usosMax']}
                    srLabel="Usos máximos"
                    inputClassName="input-xs"
                  />
                  <button
                    type="button"
                    className="step"
                    aria-label="Recuperar um uso"
                    onClick={() => use(i, 1)}
                  >
                    +
                  </button>
                </div>
                <NumberField
                  path={[...p, 'reprimidas']}
                  label="Repr."
                  className="sp-repr"
                  inputClassName="input-xs"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  icon="trash"
                  aria-label={`Remover magia ${i + 1}`}
                  onClick={() => remove(i)}
                />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
