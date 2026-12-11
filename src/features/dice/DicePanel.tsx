import { useEffect, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import {
  addToTray,
  critLimit,
  diceCount,
  fakeFace,
  formatTerms,
  parseExpression,
  riskTerms,
  sidesOf,
  TRAY_SIDES,
  type DiceTerm,
} from '../../rules/dice';
import { shiftDie } from '../../rules/statuses';
import { COMBAT_ATTRS, SOCIAL_SKILLS } from '../sheet/schema';
import { TIER_LABELS, withModifier } from '../sheet/derived';
import { useDice, type DiceCharacter } from './diceContext';
import { DieFace, DieShape } from './DieFace';
import { OutcomeBadge, RollCard, RollDice } from './RollCard';
import { Button, Meter, useConfirm } from '../../ui';

type Tab = 'personagem' | 'bandeja';

export function DicePanel() {
  const confirm = useConfirm();
  const { open, setOpen, character, rolls, secret, setSecret, clear } = useDice();
  const isGm = useAuth().profile?.role === 'gm';
  const [tab, setTab] = useState<Tab>('personagem');
  const shownTab: Tab = character ? tab : 'bandeja';

  // On wide screens the page makes room for the panel instead of hiding under it.
  useEffect(() => {
    if (!open) return;
    document.body.classList.add('dice-open');
    return () => document.body.classList.remove('dice-open');
  }, [open]);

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
      <div className="dice-scrim" aria-hidden="true" />
      <aside className="dice-panel" aria-label="Dados">
        <header className="dice-panel-head">
          <h2 className="title dice-panel-title">Dados</h2>
          <Button
            variant="ghost"
            icon="close"
            onClick={() => setOpen(false)}
            aria-label="Fechar dados"
          />
        </header>

        <RollStage />

        <div className="dice-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={shownTab === 'personagem'}
            disabled={!character}
            title={character ? undefined : 'Abra uma ficha para rolar pelo personagem'}
            onClick={() => setTab('personagem')}
          >
            {character ? character.name : 'Personagem'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={shownTab === 'bandeja'}
            onClick={() => setTab('bandeja')}
          >
            Bandeja
          </button>
        </div>

        {shownTab === 'personagem' && character ? <CharacterRolls c={character} /> : <TrayRolls />}

        <label className="dice-secret">
          <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
          {isGm ? 'Rolagem secreta (só você vê)' : 'Só o mestre vê o resultado'}
        </label>

        <section className="dice-log" aria-label="Histórico de rolagens">
          <div className="dice-log-head">
            <h3 className="sub">Histórico da mesa</h3>
            {isGm && rolls.length > 0 && (
              <button
                type="button"
                className="btn-ghost btn-xs danger"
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
          {rolls.length === 0 ? (
            <p className="hint">Nenhuma rolagem ainda.</p>
          ) : (
            <ul className="plain-list dice-log-list">
              {rolls.map((r) => (
                <RollCard key={r.id} row={r} />
              ))}
            </ul>
          )}
        </section>
      </aside>
    </>
  );
}

/** The latest roll by this user, big: tumbling while the server rolls, then the result. */
function RollStage() {
  const { stage } = useDice();
  const [, setTick] = useState(0);
  const pending = stage.pending;

  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setTick((n) => n + 1), 70);
    return () => clearInterval(t);
  }, [pending]);

  if (pending) {
    const faces = pending.flatMap((t) => Array.from({ length: t.n }, () => t)).slice(0, 24);
    return (
      <div className="roll-stage is-rolling" aria-live="polite" aria-busy>
        <div className="roll-dice">
          {faces.map((t, i) => (
            <DieFace
              key={i}
              sides={t.sides}
              value={fakeFace(t.sides)}
              negative={t.sign < 0}
              tag={t.tag}
              tumbling
              size="lg"
            />
          ))}
        </div>
        <span className="roll-stage-total">…</span>
      </div>
    );
  }
  if (stage.error) {
    return (
      <div className="roll-stage">
        <p className="form-error">{stage.error}</p>
      </div>
    );
  }
  if (!stage.row) {
    return (
      <div className="roll-stage is-empty">
        <p className="hint">Escolha os dados e role. Todos na mesa veem o resultado.</p>
      </div>
    );
  }
  const row = stage.row;
  return (
    <div className="roll-stage" aria-live="polite">
      <div className="roll-stage-main">
        <RollDice row={row} size="lg" />
        <span className="roll-stage-total" data-testid="roll-total">
          {row.total}
        </span>
      </div>
      <div className="roll-stage-foot">
        <span className="hint">{row.label}</span>
        <OutcomeBadge row={row} />
      </div>
    </div>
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

const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

function CharacterRolls({ c }: { c: DiceCharacter }) {
  const { roll, stage } = useDice();
  const busy = stage.pending !== null;
  const d = c.derived;
  const [category, setCategory] = useState(0);
  const [combatLuck, setCombatLuck] = useState(0);
  const [margin, setMargin] = useState(0);
  const [freeCrit, setFreeCrit] = useState(false);
  const [skill, setSkill] = useState<string>('charme');
  const [risk, setRisk] = useState<0 | 4 | 6>(0);
  const [testLuck, setTestLuck] = useState(0);
  const [difficulty, setDifficulty] = useState('');
  const luck = Math.max(0, c.luck);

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
      <div className="dice-luck">
        <Meter
          label="Sorte"
          tone="ember"
          value={luck}
          max={Math.max(1, luck, d.attr.SOR.total)}
          compact
        />
      </div>

      <section className="dice-section">
        <h3 className="sub">Combate</h3>
        <div className="dice-quick">
          <button
            type="button"
            className="dice-quick-btn"
            disabled={busy || d.acerto.blocked}
            onClick={() => void pool('acerto')}
          >
            <span>Acerto</span>
            <strong>
              {d.acerto.count}
              {hitDie}
            </strong>
          </button>
          <button
            type="button"
            className="dice-quick-btn"
            disabled={busy || d.esquiva.blocked}
            title={d.esquiva.blocked ? 'Uma condição impede a esquiva' : undefined}
            onClick={() => void pool('esquiva')}
          >
            <span>Esquiva</span>
            <strong>{d.esquiva.blocked ? '—' : `${d.esquiva.count}${dodgeDie}`}</strong>
          </button>
          <button
            type="button"
            className="dice-quick-btn"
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
            <span>Iniciativa</span>
            <strong>{withModifier('1d12', d.iniciativa)}</strong>
          </button>
        </div>
        {d.danoArma && (
          <button
            type="button"
            className="dice-quick-btn dice-wide"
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
          <Stepper
            label="Cargas (+1d6 cada)"
            value={Math.min(combatLuck, luck)}
            min={0}
            max={luck}
            onChange={setCombatLuck}
          />
        </div>
        <p className="hint">
          Magias com HDC +X: ajuste a categoria antes de rolar. Depois de rolar, ainda dá para
          gastar Cargas no histórico.
        </p>
      </section>

      <section className="dice-section">
        <h3 className="sub">Acerto crítico</h3>
        <div className="dice-options">
          <Stepper
            label="Margem de Crítico"
            value={margin}
            min={-2}
            max={8}
            onChange={setMargin}
            format={signed}
          />
          <label className="dice-check">
            <input
              type="checkbox"
              checked={freeCrit}
              onChange={(e) => setFreeCrit(e.target.checked)}
            />
            Sem gastar Carga
          </label>
        </div>
        <button
          type="button"
          className="btn dice-wide"
          disabled={busy || (!freeCrit && luck < 1)}
          onClick={() =>
            void roll({
              kind: 'critico',
              label: 'Crítico',
              terms: [{ n: 1, sides: 10, sign: 1 }],
              luck: freeCrit ? 0 : 1,
              meta: { limite: limit },
            })
          }
        >
          Rolar crítico (1d10, confirma com {limit} ou menos)
        </button>
        {!freeCrit && luck < 1 && (
          <p className="hint">Sem Cargas de Sorte para tentar o crítico.</p>
        )}
      </section>

      <section className="dice-section">
        <h3 className="sub">Teste de habilidade</h3>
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
          <Stepper
            label="Cargas (+1 cada)"
            value={Math.min(testLuck, luck)}
            min={0}
            max={luck}
            onChange={setTestLuck}
          />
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
        <button type="button" className="btn dice-wide" disabled={busy} onClick={() => void test()}>
          Rolar {skillInfo.label} ({skillInfo.desc}
          {risk ? ` + d${risk} − d${risk}` : ''}
          {testLuck ? ` + ${Math.min(testLuck, luck)}` : ''})
        </button>
      </section>
    </div>
  );
}

function TrayRolls() {
  const { roll, stage, character } = useDice();
  const busy = stage.pending !== null;
  const [tray, setTray] = useState<DiceTerm[]>([]);
  const [modifier, setModifier] = useState(0);
  const [expr, setExpr] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const vars = character
    ? Object.fromEntries(COMBAT_ATTRS.map((a) => [a.key, character.derived.attr[a.key].total]))
    : {};

  async function go() {
    setError(null);
    let terms = tray;
    let mod = modifier;
    if (expr.trim()) {
      try {
        ({ terms, modifier: mod } = parseExpression(expr, vars));
      } catch (e) {
        setError((e as Error).message);
        return;
      }
    }
    if (diceCount(terms) === 0 && mod === 0) {
      setError('Escolha pelo menos um dado.');
      return;
    }
    await roll({
      kind: 'livre',
      label: label.trim() || (expr.trim() ? expr.trim() : formatTerms(terms, mod)),
      terms,
      modifier: mod,
      meta: expr.trim() ? { expr: expr.trim() } : {},
    });
  }

  return (
    <div className="dice-section-list">
      <div className="dice-tray-buttons" aria-label="Adicionar dado">
        {TRAY_SIDES.map((s) => (
          <button
            key={s}
            type="button"
            className="dice-add"
            onClick={() => {
              setExpr('');
              setTray((t) => addToTray(t, s));
            }}
            aria-label={`Adicionar d${s}`}
          >
            <DieShape sides={s} />
            <span>d{s}</span>
          </button>
        ))}
      </div>

      <div className="dice-tray" aria-live="polite">
        {tray.length === 0 ? (
          <span className="hint">Toque nos dados para montar a rolagem.</span>
        ) : (
          tray.map((t) => (
            <span key={t.sides} className="dice-tray-chip">
              <button
                type="button"
                aria-label={`Remover um d${t.sides}`}
                onClick={() => setTray((x) => addToTray(x, t.sides, -1))}
              >
                −
              </button>
              <span>
                {t.n}d{t.sides}
              </span>
            </span>
          ))
        )}
      </div>

      <div className="dice-options">
        <Stepper
          label="Modificador"
          value={modifier}
          min={-50}
          max={50}
          onChange={setModifier}
          format={signed}
        />
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            setTray([]);
            setModifier(0);
            setExpr('');
            setError(null);
          }}
        >
          Limpar
        </button>
      </div>

      <label className="label">
        Ou digite a fórmula
        <input
          className="input"
          placeholder={character ? 'Ex.: FORd10 + 2, 2d6 + 3' : 'Ex.: 2d6 + 3'}
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void go();
          }}
        />
      </label>
      <label className="label">
        Para quê? (opcional)
        <input
          className="input"
          maxLength={120}
          placeholder="Ex.: dano de Agi"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <button type="button" className="btn dice-wide" disabled={busy} onClick={() => void go()}>
        Rolar {expr.trim() ? expr.trim() : formatTerms(tray, modifier)}
      </button>
    </div>
  );
}
