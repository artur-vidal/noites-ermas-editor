import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/context';
import {
  critLimit,
  fakeFace,
  formatTerms,
  parseExpression,
  riskTerms,
  sidesOf,
  type DiceTerm,
  type RollRow,
} from '../../rules/dice';
import { shiftDie } from '../../rules/statuses';
import { COMBAT_ATTRS, SOCIAL_SKILLS, type CombatAttr } from '../sheet/schema';
import { formulaVars } from '../../rules/equipment';
import { TIER_LABELS, withModifier } from '../sheet/derived';
import { useDice, type DiceCharacter } from './diceContext';
import { DieFace } from './DieFace';
import { RollCard } from './RollCard';
import { prefersReducedMotion } from '../../ui/motion/reducedMotion';
import { Button, Field, Icon, Input, Meter, SubTabs, Tip, useConfirm } from '../../ui';

export function DicePanel() {
  const confirm = useConfirm();
  const { open, setOpen, character, rolls, secret, setSecret, clear, stage, loadLog } = useDice();
  const panelRef = useRef<HTMLElement>(null);
  const logRef = useRef<HTMLElement>(null);
  const rolling = stage.pending !== null;

  // A roll starts: bring the table's rolls a little above the middle of the drawer, so the
  // player sees their own roll land without losing what is above.
  useEffect(() => {
    const panel = panelRef.current;
    const log = logRef.current;
    if (!rolling || !panel || !log) return;
    const top = Math.max(0, log.offsetTop - panel.clientHeight * 0.4);
    if (Math.abs(panel.scrollTop - top) < 8) return;
    panel.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [rolling]);
  const isGm = useAuth().profile?.role === 'gm';

  // The log is fetched the first time the drawer opens (then kept live).
  useEffect(() => {
    if (open) loadLog();
  }, [open, loadLog]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <>
      {/* The drawer sits over the app; a click on the dimmed page closes it. */}
      <div className="dice-scrim" aria-hidden="true" onClick={() => setOpen(false)} />
      <aside ref={panelRef} className="dice-panel" aria-label="Dados">
        <header className="dice-panel-head">
          <h2 className="title dice-panel-title">
            Dados
            <Tip label="Ajuda: como rolar">
              Escolha uma rolagem e role. Todos na mesa veem o resultado, a menos que a rolagem seja
              secreta.
            </Tip>
          </h2>
          <Button
            variant="ghost"
            icon="close"
            onClick={() => setOpen(false)}
            aria-label="Fechar dados"
          />
        </header>

        <RollError />

        {character ? <CharacterRolls c={character} custom={<CustomRoll />} /> : <CustomRoll />}

        <label className="dice-secret">
          <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
          {isGm ? 'Rolagem secreta (só você vê)' : 'Só o mestre vê o resultado'}
        </label>

        <section ref={logRef} className="dice-log" aria-label="Histórico de rolagens">
          <div className="dice-log-head">
            <h3 className="eyebrow dice-eyebrow">Rolagens da mesa</h3>
            {isGm && rolls.length > 0 && (
              <button
                type="button"
                className="vg-btn vg-btn-ghost is-danger vg-btn-sm"
                onClick={async () => {
                  if (
                    await confirm({
                      title: 'Apagar todo o histórico de rolagens?',
                      tone: 'danger',
                      confirmLabel: 'Apagar',
                    })
                  )
                    void clear();
                }}
              >
                Limpar
              </button>
            )}
          </div>
          <PendingRoll />
          {rolls.length === 0 ? (
            <p className="hint">Nenhuma rolagem ainda.</p>
          ) : (
            <RollList rolls={rolls} />
          )}
        </section>
      </aside>
    </>
  );
}

/** Cards drawn while the drawer slides in; the rest follow in small batches after it. */
const FIRST_CARDS = 12;
const MORE_CARDS = 20;

/**
 * The table's log. Mounted with the drawer, so each opening starts with the first cards only:
 * the slide-in stays smooth and the older rolls (below the fold) fill in right after.
 */
function RollList({ rolls }: { rolls: RollRow[] }) {
  const [shown, setShown] = useState(FIRST_CARDS);
  const more = shown < rolls.length;
  useEffect(() => {
    if (!more) return;
    // The first batch waits for the slide-in (--dur-slow); then one batch per frame or so.
    const t = setTimeout(() => setShown((n) => n + MORE_CARDS), shown === FIRST_CARDS ? 400 : 40);
    return () => clearTimeout(t);
  }, [more, shown]);
  return (
    <ul className="plain-list dice-log-list">
      {rolls.slice(0, shown).map((r) => (
        <RollCard key={r.id} row={r} />
      ))}
    </ul>
  );
}

/** While the server rolls: tumbling dice on top of the table's log. */
function PendingRoll() {
  const { stage } = useDice();
  const [, setTick] = useState(0);
  const pending = stage.pending;

  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setTick((n) => n + 1), 70);
    return () => clearInterval(t);
  }, [pending]);

  if (!pending) return null;
  const faces = pending.flatMap((t) => Array.from({ length: t.n }, () => t)).slice(0, 24);
  return (
    <div className="roll-pending" aria-live="polite" aria-busy>
      <div className="roll-dice">
        {faces.map((t, i) => (
          <DieFace
            key={i}
            sides={t.sides}
            value={fakeFace(t.sides)}
            negative={t.sign < 0}
            tag={t.tag}
            tumbling
          />
        ))}
      </div>
      <span className="roll-pending-total">…</span>
    </div>
  );
}

/** A roll the server refused. */
function RollError() {
  const { stage } = useDice();
  if (!stage.error || stage.pending) return null;
  return (
    <p className="form-error" role="alert">
      {stage.error}
    </p>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  format = (v) => String(v),
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <div className="dice-stepper">
      <span className="dice-stepper-label">{label}</span>
      <div className="dice-stepper-row">
        <button
          type="button"
          aria-label={`${label}: menos`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <output aria-label={label}>{format(value)}</output>
        <button
          type="button"
          aria-label={`${label}: mais`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </div>
    </div>
  );
}

const ROLL_TABS = [
  { id: 'combate', label: 'Combate' },
  { id: 'habilidades', label: 'Habilidades' },
];

const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

function CharacterRolls({ c, custom }: { c: DiceCharacter; custom: ReactNode }) {
  const { roll, stage } = useDice();
  const busy = stage.pending !== null;
  const d = c.derived;
  const [tab, setTab] = useState<'combate' | 'habilidades'>('combate');
  const [category, setCategory] = useState(0);
  const [combatLuck, setCombatLuck] = useState(0);
  const [margin, setMargin] = useState(0);
  const [freeCrit, setFreeCrit] = useState(false);
  const [skill, setSkill] = useState<string>('charme');
  const [risk, setRisk] = useState<0 | 4 | 6>(0);
  const [testLuck, setTestLuck] = useState(0);
  const [difficulty, setDifficulty] = useState('');
  const luck = Math.max(0, c.luck);
  const noLuck = c.noLuck === true;
  const critFree = freeCrit || noLuck;

  const hitDie = shiftDie(d.acerto.die, category);
  const dodgeDie = shiftDie(d.esquiva.die, category);

  async function pool(kind: 'acerto' | 'esquiva') {
    const p = kind === 'acerto' ? d.acerto : d.esquiva;
    const die = kind === 'acerto' ? hitDie : dodgeDie;
    const row = await roll({
      kind,
      label: kind === 'acerto' ? 'Acerto' : 'Esquiva',
      terms: [{ n: p.count, sides: sidesOf(die), sign: 1, tag: kind }],
      luck: combatLuck,
    });
    if (row) setCombatLuck(0);
  }

  const skillInfo = (() => {
    const attr = COMBAT_ATTRS.find((a) => a.key === skill);
    if (attr) return { label: attr.label, value: d.attr[attr.key].total, desc: attr.key };
    const s = SOCIAL_SKILLS.find((x) => x.key === skill)!;
    const tier = d.social[s.key].tier;
    return { label: s.label, value: tier, desc: `Grau ${TIER_LABELS[tier] ?? tier}` };
  })();

  async function test() {
    const dif = difficulty.trim() === '' ? undefined : Number(difficulty);
    const row = await roll({
      kind: 'teste',
      label: `Teste de ${skillInfo.label}`,
      terms: riskTerms(risk),
      modifier: skillInfo.value,
      luck: testLuck,
      meta: dif !== undefined && Number.isFinite(dif) ? { dificuldade: dif } : {},
    });
    if (row) setTestLuck(0);
  }

  const limit = critLimit(margin);

  return (
    <div className="dice-section-list">
      <div className="dice-char-head">
        <h3 className="eyebrow dice-eyebrow">Rolagens de {c.name}</h3>
        <SubTabs
          items={ROLL_TABS}
          value={tab}
          onChange={(t) => setTab(t as 'combate' | 'habilidades')}
          label="Tipo de rolagem"
        />
      </div>

      {tab === 'combate' ? (
        <div key="combate" className="dice-tab">
          <section className="dice-section">
            <div className="dice-quick">
              <button
                type="button"
                className="vg-btn vg-btn-secondary vg-btn-md dice-quick-btn"
                disabled={busy || d.acerto.blocked}
                onClick={() => void pool('acerto')}
              >
                <Icon name="dice" size={22} />
                <span>Acerto</span>
                <strong>
                  {d.acerto.count}
                  {hitDie}
                </strong>
              </button>
              <button
                type="button"
                className="vg-btn vg-btn-secondary vg-btn-md dice-quick-btn"
                disabled={busy || d.esquiva.blocked}
                title={d.esquiva.blocked ? 'Uma condição impede a esquiva' : undefined}
                onClick={() => void pool('esquiva')}
              >
                <Icon name="dice" size={22} />
                <span>Esquiva</span>
                <strong>{d.esquiva.blocked ? '—' : `${d.esquiva.count}${dodgeDie}`}</strong>
              </button>
              <button
                type="button"
                className="vg-btn vg-btn-secondary vg-btn-md dice-quick-btn"
                disabled={busy}
                onClick={() =>
                  void roll({
                    kind: 'iniciativa',
                    label: 'Iniciativa',
                    terms: [{ n: 1, sides: 12, sign: 1 }],
                    modifier: d.iniciativa,
                  })
                }
              >
                <Icon name="dice" size={22} />
                <span>Iniciativa</span>
                <strong>{withModifier('1d12', d.iniciativa)}</strong>
              </button>
            </div>
            {d.danoArma && (
              <button
                type="button"
                className="vg-btn vg-btn-secondary vg-btn-md dice-quick-btn dice-wide"
                disabled={busy}
                onClick={() =>
                  void roll({
                    kind: 'dano',
                    label: 'Dano da arma',
                    terms: d.danoArma!.terms,
                    modifier: d.danoArma!.modifier,
                  })
                }
              >
                <Icon name="dice" size={22} />
                <span>Dano da arma</span>
                <strong>{formatTerms(d.danoArma.terms, d.danoArma.modifier)}</strong>
              </button>
            )}
            <div className="dice-options">
              <Stepper
                label="Categoria do dado"
                value={category}
                min={-4}
                max={3}
                onChange={setCategory}
                format={signed}
              />
              {!noLuck && (
                <Stepper
                  label="Cargas (+1d6 cada)"
                  value={Math.min(combatLuck, luck)}
                  min={0}
                  max={luck}
                  onChange={setCombatLuck}
                />
              )}
              <Tip label="Ajuda: categoria e cargas">
                Magias com HDC +X: ajuste a categoria antes de rolar. Depois de rolar, ainda dá para
                gastar Cargas no histórico.
              </Tip>
            </div>
          </section>
          <section className="dice-section">
            <h3 className="eyebrow dice-eyebrow">Acerto crítico</h3>
            <div className="dice-options">
              <Stepper
                label="Margem de Crítico Adicional"
                value={margin}
                min={-2}
                max={8}
                onChange={setMargin}
                format={signed}
              />
              {!noLuck && (
                <label className="dice-check">
                  <input
                    type="checkbox"
                    checked={freeCrit}
                    onChange={(e) => setFreeCrit(e.target.checked)}
                  />
                  Sem gastar Carga
                </label>
              )}
            </div>
            <button
              type="button"
              className="vg-btn vg-btn-secondary vg-btn-md dice-wide"
              disabled={busy || (!critFree && luck < 1)}
              onClick={() =>
                void roll({
                  kind: 'critico',
                  label: 'Crítico',
                  terms: [{ n: 1, sides: 10, sign: 1 }],
                  luck: critFree ? 0 : 1,
                  meta: { limite: limit },
                })
              }
            >
              <Icon name="dice" size={22} />
              Rolar crítico (1d10, confirma com {limit} ou menos)
            </button>
            {!critFree && luck < 1 && (
              <p className="hint">Sem Cargas de Sorte para tentar o crítico.</p>
            )}
            {!noLuck && (
              <div className="dice-luck">
                <Meter
                  label="Sorte"
                  tone="ember"
                  value={luck}
                  max={Math.max(1, luck, d.attr.SOR.total)}
                  compact
                />
              </div>
            )}
          </section>
        </div>
      ) : (
        <div key="habilidades" className="dice-tab">
          <section className="dice-section">
            <h3 className="eyebrow dice-eyebrow">Teste de habilidade</h3>
            <label className="label">
              Habilidade
              <select className="input" value={skill} onChange={(e) => setSkill(e.target.value)}>
                <optgroup label="Sociais (Grau)">
                  {SOCIAL_SKILLS.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label} — Grau {TIER_LABELS[d.social[s.key].tier] ?? d.social[s.key].tier}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Combate">
                  {COMBAT_ATTRS.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label} — {d.attr[a.key].total}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <div className="dice-segment" role="radiogroup" aria-label="Arriscar">
              {([0, 4, 6] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={risk === r}
                  onClick={() => setRisk(r)}
                >
                  {r === 0 ? 'Sem risco' : `Arriscar d${r}`}
                </button>
              ))}
            </div>
            <div className="dice-options">
              {!noLuck && (
                <Stepper
                  label="Cargas (+1 cada)"
                  value={Math.min(testLuck, luck)}
                  min={0}
                  max={luck}
                  onChange={setTestLuck}
                />
              )}
              <label className="label dice-dif">
                Dificuldade
                <input
                  className="input"
                  inputMode="numeric"
                  placeholder="—"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value.replace(/[^\d-]/g, ''))}
                />
              </label>
            </div>
            <button
              type="button"
              className="vg-btn vg-btn-secondary vg-btn-md dice-wide"
              disabled={busy}
              onClick={() => void test()}
            >
              <Icon name="dice" size={22} />
              Rolar {skillInfo.label} ({skillInfo.desc}
              {risk ? ` + d${risk} − d${risk}` : ''}
              {testLuck ? ` + ${Math.min(testLuck, luck)}` : ''})
            </button>
          </section>
        </div>
      )}

      {custom}
    </div>
  );
}

function CustomRoll() {
  const { roll, stage, character } = useDice();
  const busy = stage.pending !== null;
  const [expr, setExpr] = useState('');
  const [error, setError] = useState<string | null>(null);

  // The sheet's attributes, plus HAB (the better of FOR and MAG).
  const vars = character
    ? formulaVars(
        Object.fromEntries(
          COMBAT_ATTRS.map((a) => [a.key, character.derived.attr[a.key].total]),
        ) as Record<CombatAttr, number>,
      )
    : {};

  async function go() {
    setError(null);
    const text = expr.trim();
    if (!text) {
      setError('Escreva a rolagem, por exemplo 2d6 + 3.');
      return;
    }
    let parsed: { terms: DiceTerm[]; modifier: number };
    try {
      parsed = parseExpression(text, vars);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    await roll({
      kind: 'livre',
      label: text,
      terms: parsed.terms,
      modifier: parsed.modifier,
      meta: { expr: text },
    });
  }

  return (
    <section className="dice-section dice-custom" aria-label="Fórmula">
      <div className="dice-custom-row">
        <Field
          label="Rolagem personalizada"
          hint={
            character
              ? 'Escreva como 2d6 + 3, 1d12 + AGI ou HABd6 (HAB = maior entre FOR e MAG).'
              : 'Escreva como 2d6 + 3 ou 1d20.'
          }
          className="dice-custom-field"
        >
          <Input
            placeholder="2d6 + 3"
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void go();
            }}
          />
        </Field>
        <Button
          icon="dice"
          disabled={busy}
          aria-label={expr.trim() ? `Rolar ${expr.trim()}` : 'Rolar'}
          onClick={() => void go()}
        >
          Rolar
        </Button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </section>
  );
}
