import {
  Button,
  Card,
  Dialog,
  EmptyState,
  Icon,
  Loading,
  Meter,
  SkeletonHead,
  SkeletonRows,
  SkeletonSheet,
  Squiggle,
  Stamp,
  Tip,
  type StampTone,
} from '../../ui';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useGameLists } from '../campaign/gameListsContext';
import { useDiceActions } from '../dice/diceContext';
import { derive } from '../sheet/derived';
import { normalizeSheet } from '../sheet/schema';
import { useParty, type PartyRow } from '../gm/useParty';
import {
  markersLeft,
  reduceDamage,
  sortEntries,
  type CombatEntry,
  type EnemySheet,
} from './combat';
import { CompendiumPicker } from '../compendium/CompendiumPicker';
import type { CompendiumEntry } from '../compendium/compendium';
import { RESISTANCE_KEYS } from '../sheet/schema';
import { useCombat } from './combatContext';
import { useCombatActions, type NewEnemy } from './useCombatActions';
import { enemyFromNpcSheet } from './npcEnemy';
import { useNpcSheets } from '../npcSheets/npcSheets';
import { sheetHref } from '../sheet/sheetRoute';
import { supabase } from '../../lib/supabase';
import '../sheet/sheet.css';
import '../gm/party.css';
import './combat.css';
import { useConfirm } from '../../ui';

/** GM: initiative order, turns, enemy HP, Death's Door. Players see the order in a banner. */
export function CombatPage() {
  const confirm = useConfirm();
  const { rows } = useParty();
  const { state, entries } = useCombat();
  const actions = useCombatActions(rows);
  const { setOpen: openDice } = useDiceActions();
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(true);
  const [topUpLuck, setTopUpLuck] = useState(true);
  const [resetUses, setResetUses] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());

  async function run(fn: () => Promise<string[] | void>) {
    setBusy(true);
    try {
      const lines = await fn();
      if (lines && lines.length) {
        const at = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        setLog((l) => [...lines.map((x) => `${at} · ${x}`), ...l].slice(0, 60));
      }
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return (
      <Loading>
        <SkeletonHead />
        <div className="vg-sk-split">
          <SkeletonRows rows={4} lead={36} trail sheets />
          <SkeletonSheet lines={3} />
        </div>
      </Loading>
    );
  }

  const order = sortEntries(entries);
  const outside = (rows ?? []).filter((r) => !entries.some((e) => e.character_id === r.id));
  const waiting = order.filter((e) => e.init === null);
  const phase = !state.active
    ? 'Sem combate'
    : state.round === 0
      ? 'Iniciativa'
      : `Rodada ${state.round}`;
  const current = order.find((e) => e.id === state.turn);

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title cbt-title">
            Combate
            <Tip label="Ajuda: o que os jogadores veem">
              Ordem de iniciativa, turnos e PV dos inimigos. Os jogadores veem a ordem (sem o PV dos
              inimigos nem os ocultos).
            </Tip>
          </h1>
        </div>
        <span className={`cbt-phase ${state.active ? 'is-on' : ''}`} role="status">
          {phase}
        </span>
      </header>

      <div className="cbt-layout">
        <div className="cbt-side">
          {!state.active ? (
            <section className="card">
              <h2 className="card-title">Preparar combate</h2>
              {!rows ? (
                <p className="hint">Carregando personagens…</p>
              ) : (
                <>
                  <fieldset className="combat-pick">
                    <legend className="label">Personagens no combate</legend>
                    {outside.map((r) => (
                      <label key={r.id} className="dice-check">
                        <input
                          type="checkbox"
                          checked={!excluded.has(r.id)}
                          onChange={(e) =>
                            setExcluded((s) => {
                              const n = new Set(s);
                              if (e.target.checked) n.delete(r.id);
                              else n.add(r.id);
                              return n;
                            })
                          }
                        />
                        {characterName(r)}
                      </label>
                    ))}
                    {outside.length === 0 && (
                      <p className="hint">Todos já estão na lista abaixo.</p>
                    )}
                  </fieldset>
                  <label className="dice-check">
                    <input
                      type="checkbox"
                      checked={topUpLuck}
                      onChange={(e) => setTopUpLuck(e.target.checked)}
                    />
                    Completar Cargas de Sorte até a SOR (temporárias: somem no fim)
                  </label>
                  <button
                    type="button"
                    className="vg-btn vg-btn-primary vg-btn-md"
                    disabled={busy}
                    onClick={() =>
                      void run(() =>
                        actions.start(
                          outside.filter((r) => !excluded.has(r.id)),
                          topUpLuck,
                        ),
                      )
                    }
                  >
                    Iniciar combate
                  </button>
                  <p className="hint">
                    Os jogadores recebem um aviso para rolar a iniciativa; o resultado entra aqui
                    sozinho. Dá para adicionar inimigos antes ou durante a luta.
                  </p>
                </>
              )}
            </section>
          ) : (
            <section className="vg-card vg-card-lit combat-controls cbt-turn" aria-label="Turno">
              {state.round === 0 ? (
                <>
                  <p>
                    {waiting.length === 0
                      ? 'Todos rolaram a iniciativa.'
                      : `Faltam rolar: ${waiting.map((e) => e.name).join(', ')}.`}
                  </p>
                  <div className="row-wrap">
                    <button
                      type="button"
                      className="vg-btn vg-btn-secondary vg-btn-sm"
                      disabled={busy || !waiting.some((e) => e.kind === 'npc')}
                      onClick={() => void run(actions.rollEnemyInitiative)}
                    >
                      <Icon name="dice" size={20} />
                      Rolar iniciativa dos inimigos
                    </button>
                    <button
                      type="button"
                      className="vg-btn vg-btn-primary vg-btn-md"
                      disabled={busy || order.length === 0}
                      onClick={() => void run(() => actions.next(false))}
                    >
                      Começar a rodada 1
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <header className="vg-card-head">
                    <div className="vg-card-titles">
                      <p className="vg-card-eyebrow">Agora · {phase}</p>
                      <h2 className="vg-card-title">
                        <span>Turno de {current?.name ?? '—'}</span>
                        <Squiggle />
                      </h2>
                    </div>
                  </header>
                  {current && <p className="small cbt-turn-sum">{turnSummary(current, actions)}</p>}
                  <div className="row-wrap">
                    <button
                      type="button"
                      className="vg-btn vg-btn-secondary vg-btn-sm"
                      disabled={busy}
                      onClick={() => void run(actions.back)}
                    >
                      <Icon name="chevron-left" size={16} />
                      Voltar
                    </button>
                    <button
                      type="button"
                      className="vg-btn vg-btn-primary vg-btn-md"
                      disabled={busy}
                      onClick={() => void run(() => actions.next(tick))}
                    >
                      Próximo turno
                      <Icon name="chevron-right" size={18} />
                    </button>
                    <label className="dice-check">
                      <input
                        type="checkbox"
                        checked={tick}
                        onChange={(e) => setTick(e.target.checked)}
                      />
                      Descontar rodadas de buffs e condições no fim do turno
                    </label>
                  </div>
                </>
              )}
              <div className="row-wrap combat-end">
                <label className="dice-check">
                  <input
                    type="checkbox"
                    checked={resetUses}
                    onChange={(e) => setResetUses(e.target.checked)}
                  />
                  Ao encerrar, recuperar poderes “por combate”
                </label>
                <button
                  type="button"
                  className="vg-btn vg-btn-ghost is-danger vg-btn-sm"
                  disabled={busy}
                  onClick={async () => {
                    const ok = await confirm({
                      title: 'Encerrar o combate?',
                      body: 'A lista de inimigos é apagada.',
                      tone: 'danger',
                      confirmLabel: 'Encerrar',
                    });
                    if (ok) void run(() => actions.end({ resetUses }));
                  }}
                >
                  Encerrar combate
                </button>
                <button
                  type="button"
                  className="vg-btn vg-btn-secondary vg-btn-sm"
                  onClick={() => openDice(true)}
                >
                  <Icon name="dice" size={16} />
                  Abrir dados
                </button>
              </div>
            </section>
          )}

          {state.active && current?.kind === 'npc' && (
            <EnemyCard
              entry={current}
              onRoll={() => openDice(true)}
              onRemove={() => void run(() => actions.remove(current.id))}
            />
          )}

          <EnemyForm busy={busy} onAdd={(e) => void run(() => actions.addEnemies(e))} />

          {log.length > 0 && (
            <section className="card">
              <h2 className="card-title">Registro</h2>
              <ul className="plain-list combat-log" aria-label="Registro do combate">
                {log.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="cbt-main">
          <section className="cbt-order-block">
            <h2 className="heading sheet-h">Ordem de iniciativa</h2>
            {order.length === 0 ? (
              <EmptyState icon="combat" title="Ninguém ainda.">
                Escolha os personagens e adicione inimigos ao lado.
              </EmptyState>
            ) : (
              <ol className="combat-order" aria-label="Ordem de iniciativa">
                {order.map((e) =>
                  e.kind === 'pc' ? (
                    <PcRow
                      key={e.id}
                      entry={e}
                      row={actions.rowOf(e.character_id)}
                      isTurn={state.turn === e.id}
                      busy={busy}
                      run={run}
                      actions={actions}
                    />
                  ) : (
                    <NpcRow
                      key={e.id}
                      entry={e}
                      isTurn={state.turn === e.id}
                      busy={busy}
                      run={run}
                      actions={actions}
                    />
                  ),
                )}
              </ol>
            )}
            {state.active && outside.length > 0 && (
              <div className="row-wrap">
                <span className="hint">Entrar na luta:</span>
                {outside.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="vg-btn vg-btn-secondary vg-btn-sm"
                    disabled={busy}
                    onClick={() => void run(() => actions.addCharacters([r], topUpLuck))}
                  >
                    + {characterName(r)}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/** One line under "Turno de X": who they are and what they roll. */
function turnSummary(e: CombatEntry, actions: Actions): string {
  if (e.kind === 'npc') {
    return [
      'Inimigo',
      e.data.nivel ? `Nv. ${e.data.nivel}` : '',
      `AGI ${e.agi}`,
      e.hp_max !== null ? `PV ${e.hp ?? e.hp_max}/${e.hp_max}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const row = actions.rowOf(e.character_id);
  if (!row) return '';
  const sheet = normalizeSheet(row.data);
  const active = derive(sheet, []).activePersonaIndex;
  const persona = active !== null ? sheet.personas[active]?.nome : undefined;
  return [sheet.ficha.identidade.classe, persona && `Persona ativa: ${persona}`]
    .filter(Boolean)
    .join(' · ');
}

const RES_TONE: Record<string, StampTone> = {
  Fraco: 'blood',
  Absorve: 'ember',
  Resiste: 'tide',
  Anula: 'tide',
  Reflete: 'tide',
};

/** The enemy whose turn it is, at hand: HP, interactions, attributes, skills. */
function EnemyCard({
  entry,
  onRoll,
  onRemove,
}: {
  entry: CombatEntry;
  onRoll: () => void;
  onRemove: () => void;
}) {
  const s = entry.data.ficha;
  const hp = entry.hp ?? entry.hp_max ?? 0;
  const res = Object.entries(s?.resistencias ?? {}).filter(([, v]) => v);
  return (
    <Card
      className="cbt-enemy"
      aria-label={`Inimigo da vez: ${entry.name}`}
      eyebrow={s?.fichaNpc ? 'Inimigo · ficha de NPC' : s ? 'Inimigo · do compêndio' : 'Inimigo'}
      title={entry.name}
      actions={
        <Button
          variant="ghost"
          size="sm"
          icon="trash"
          aria-label={`Tirar ${entry.name} do combate`}
          onClick={onRemove}
        />
      }
    >
      {entry.hp_max !== null && <Meter label="PV" value={hp} max={entry.hp_max} />}
      {res.length > 0 && (
        <div className="cbt-enemy-res">
          <span className="vg-field-label">resistências</span>
          <div className="cbt-enemy-stamps">
            {res.map(([k, v]) => (
              <Stamp key={k} tone={RES_TONE[v] ?? 'neutral'}>
                {v}: {RES_LABEL[k] ?? k}
              </Stamp>
            ))}
          </div>
        </div>
      )}
      {s && Object.keys(s.atributos).length > 0 && (
        <p className="data cbt-enemy-attrs">
          {Object.entries(s.atributos)
            .map(([k, v]) => `${k} ${v}`)
            .join(' · ')}
        </p>
      )}
      {s && s.habilidades.length > 0 && (
        <ul className="plain-list cbt-enemy-skills">
          {s.habilidades.map((h) => (
            <li key={h.nome}>
              <strong>{h.nome}</strong>
              {h.texto ? `: ${h.texto}` : ''}
            </li>
          ))}
        </ul>
      )}
      <div className="row-wrap">
        <Button variant="secondary" size="sm" icon="dice" onClick={onRoll}>
          Rolar dano
        </Button>
        {s?.fichaNpc && <SheetLink id={s.fichaNpc} />}
      </div>
    </Card>
  );
}

/** Opens the NPC sheet an enemy was copied from. */
function SheetLink({ id }: { id: string }) {
  return (
    <Link to={sheetHref(id, 'ficha', true)} className="vg-btn vg-btn-ghost vg-btn-sm">
      Abrir ficha de NPC
    </Link>
  );
}

function characterName(r: PartyRow): string {
  const s = normalizeSheet(r.data);
  return s.ficha.identidade.personagem || r.name;
}

type Actions = ReturnType<typeof useCombatActions>;
type Run = (fn: () => Promise<string[] | void>) => Promise<void>;

function InitInput({ entry, actions }: { entry: CombatEntry; actions: Actions }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (entry.init === null ? '' : String(entry.init));
  return (
    <input
      className="input combat-init"
      inputMode="numeric"
      aria-label={`Iniciativa de ${entry.name}`}
      placeholder="—"
      value={shown}
      onChange={(e) => setDraft(e.target.value.replace(/[^\d-]/g, ''))}
      onBlur={() => {
        if (draft === null) return;
        const v = draft.trim() === '' ? null : Number(draft);
        setDraft(null);
        if (v !== entry.init && (v === null || Number.isFinite(v))) {
          void actions.updateEntry(entry.id, { init: v });
        }
      }}
    />
  );
}

function HpBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="bar-row">
      <span className="bar-label">PV</span>
      <div
        className={`bar ${pct <= 25 ? 'bar-low' : 'bar-pv'}`}
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div className="bar-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="bar-value">
        {value}/{max}
      </span>
    </div>
  );
}

/** "7" + Dano / Cura. With `rd`, damage is cut by it unless "Ignorar resistência" is checked. */
function DamageBox({
  name,
  busy,
  rd,
  onApply,
}: {
  name: string;
  busy: boolean;
  rd?: number;
  onApply: (amount: number, ignoreRd: boolean) => void;
}) {
  const [v, setV] = useState('');
  const [ignore, setIgnore] = useState(false);
  const n = Number(v);
  const ok = v.trim() !== '' && Number.isFinite(n) && n > 0;
  const apply = (sign: 1 | -1) => {
    if (!ok) return;
    onApply(sign * n, ignore);
    setV('');
  };
  const preview = ok && rd ? reduceDamage(n, rd, ignore) : null;
  return (
    <div className="combat-dmg-wrap">
      <div className="combat-dmg">
        <input
          className="input"
          inputMode="numeric"
          aria-label={`Valor de dano ou cura para ${name}`}
          placeholder="0"
          value={v}
          onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') apply(1);
          }}
        />
        <button
          type="button"
          className="vg-btn vg-btn-ghost is-danger vg-btn-sm"
          disabled={busy || !ok}
          title={preview !== null ? `Tira ${preview} PV` : undefined}
          onClick={() => apply(1)}
        >
          Dano
        </button>
        <button
          type="button"
          className="vg-btn vg-btn-secondary vg-btn-sm"
          disabled={busy || !ok}
          onClick={() => apply(-1)}
        >
          Cura
        </button>
      </div>
      {rd !== undefined && rd > 0 && (
        <label className="dice-check combat-dmg-ignore">
          <input type="checkbox" checked={ignore} onChange={(e) => setIgnore(e.target.checked)} />
          Ignorar resistência (RD {rd})
        </label>
      )}
    </div>
  );
}

function PcRow({
  entry,
  row,
  isTurn,
  busy,
  run,
  actions,
}: {
  entry: CombatEntry;
  row: PartyRow | null;
  isTurn: boolean;
  busy: boolean;
  run: Run;
  actions: Actions;
}) {
  const { statuses } = useGameLists();
  if (!row) {
    return (
      <li className="combat-row">
        <span className="hint">{entry.name} (ficha indisponível)</span>
        <button
          type="button"
          className="vg-btn vg-btn-secondary vg-btn-sm"
          onClick={() => void run(() => actions.remove(entry.id))}
        >
          Remover
        </button>
      </li>
    );
  }
  const sheet = normalizeSheet(row.data);
  const d = derive(sheet, statuses);
  const v = sheet.ficha.vitais;
  const pv = v.pvAtual ?? d.pvMax;
  const en = v.energiaAtual ?? d.energiaMax;
  const name = sheet.ficha.identidade.personagem || row.name;
  const roundsOf = (id: string) => sheet.ficha.status.find((x) => x.id === id)?.rodadas ?? null;

  return (
    <li
      className={`combat-row ${isTurn ? 'is-turn' : ''} ${d.inDeathsDoor ? 'is-danger' : ''}`}
      aria-label={name}
      aria-current={isTurn ? 'true' : undefined}
    >
      <div className="combat-cell-init">
        <InitInput entry={entry} actions={actions} />
        {entry.init === null && (
          <button
            type="button"
            className="vg-btn vg-btn-secondary vg-btn-sm"
            disabled={busy}
            onClick={() => void run(() => actions.rollCharacterInitiative(entry))}
          >
            Rolar
          </button>
        )}
      </div>
      <div className="combat-cell-main">
        <div className="combat-name">
          <Link to={`/ficha/${row.id}/combate`}>{name}</Link>
          <Stamp tone="glow">Jogador</Stamp>
          <span className="hint">
            AGI {d.attr.AGI.total} · RD {d.reducaoDano} · Sorte {v.cargasSorte ?? 0}
          </span>
        </div>
        <HpBar value={pv} max={d.pvMax} label={`PV de ${name}`} />
        <div className="hint">
          Energia {en}/{d.energiaMax}
        </div>
        {(d.statuses.length > 0 || sheet.ficha.buffs.some((b) => b.ativo)) && (
          <div className="chips">
            {d.statuses.map((s) => (
              <span key={s.id} className="chip chip-status">
                {s.def.nome}
                {roundsOf(s.id) !== null ? ` (${roundsOf(s.id)})` : ''}
              </span>
            ))}
            {sheet.ficha.buffs
              .filter((b) => b.ativo)
              .map((b) => (
                <span
                  key={b.id}
                  className={`chip ${(b.valor ?? 0) < 0 ? 'chip-debuff' : 'chip-buff'}`}
                >
                  {b.nome || b.alvo} {(b.valor ?? 0) > 0 ? '+' : ''}
                  {b.valor}
                  {b.duracao !== null ? ` (${b.duracao})` : ''}
                </span>
              ))}
          </div>
        )}
        {d.inDeathsDoor && (
          <div className="combat-death">
            <span className="danger-text">
              Portas da Morte · marcadores {markersLeft(v.marcadores)}/3
            </span>
            <button
              type="button"
              className="vg-btn vg-btn-secondary vg-btn-sm"
              disabled={busy}
              onClick={() => void run(() => actions.deathsDoor(entry))}
            >
              <Icon name="dice" size={20} />
              Rolar 1d12 (perde se &gt; {d.attr.VIT.total})
            </button>
          </div>
        )}
      </div>
      <div className="combat-cell-side">
        <DamageBox
          name={name}
          busy={busy}
          rd={d.reducaoDano}
          onApply={(n, ignore) => void run(() => actions.hurtCharacter(entry, n, ignore))}
        />
        <button
          type="button"
          className="vg-btn vg-btn-secondary vg-btn-sm"
          onClick={() => void run(() => actions.remove(entry.id))}
        >
          Tirar
        </button>
      </div>
    </li>
  );
}

function NpcRow({
  entry,
  isTurn,
  busy,
  run,
  actions,
}: {
  entry: CombatEntry;
  isTurn: boolean;
  busy: boolean;
  run: Run;
  actions: Actions;
}) {
  const { statuses } = useGameLists();
  const [statusKey, setStatusKey] = useState('');
  const [showSheet, setShowSheet] = useState(false);
  const sheetData = entry.data.ficha;
  const [rounds, setRounds] = useState('');
  const list = entry.data.status ?? [];
  const hp = entry.hp ?? entry.hp_max ?? 0;

  function addStatus(e: FormEvent) {
    e.preventDefault();
    const def = statuses.find((s) => s.key === statusKey);
    if (!def) return;
    const r = rounds.trim() === '' ? null : Number(rounds);
    void actions.updateEntry(entry.id, {
      data: {
        ...entry.data,
        status: [...list, { id: crypto.randomUUID(), nome: def.nome, rodadas: r }],
      },
    });
    setStatusKey('');
    setRounds('');
  }

  return (
    <li
      className={`combat-row npc ${isTurn ? 'is-turn' : ''} ${entry.defeated ? 'is-defeated' : ''} ${entry.hidden ? 'is-hidden' : ''}`}
      aria-label={entry.name}
      aria-current={isTurn ? 'true' : undefined}
    >
      <div className="combat-cell-init">
        <InitInput entry={entry} actions={actions} />
      </div>
      <div className="combat-cell-main">
        <div className="combat-name">
          <strong>{entry.name}</strong>
          <Stamp tone="blood">Inimigo</Stamp>
          <span className="hint">
            AGI {entry.agi}
            {entry.data.nivel ? ` · Nv. ${entry.data.nivel}` : ''}
            {entry.defeated ? ' · derrotado' : ''}
          </span>
        </div>
        {sheetData && (
          <button
            type="button"
            className="vg-btn vg-btn-secondary vg-btn-sm combat-sheet-toggle"
            aria-haspopup="dialog"
            onClick={() => setShowSheet(true)}
          >
            Ficha
          </button>
        )}
        {sheetData && (
          <Dialog
            open={showSheet}
            title={entry.name}
            hideCancel
            confirmLabel="Fechar"
            onConfirm={() => setShowSheet(false)}
            onCancel={() => setShowSheet(false)}
          >
            <EnemySheetView s={sheetData} />
          </Dialog>
        )}
        {entry.hp_max !== null && (
          <HpBar value={hp} max={entry.hp_max} label={`PV de ${entry.name}`} />
        )}
        <div className="chips">
          {list.map((s) => (
            <span key={s.id} className="chip chip-status">
              {s.nome}
              {s.rodadas !== null ? ` (${s.rodadas})` : ''}
              <button
                type="button"
                className="chip-x"
                aria-label={`Tirar ${s.nome}`}
                onClick={() =>
                  void actions.updateEntry(entry.id, {
                    data: { ...entry.data, status: list.filter((x) => x.id !== s.id) },
                  })
                }
              >
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
          <form className="combat-addstatus" onSubmit={addStatus}>
            <select
              className="input"
              aria-label={`Condição para ${entry.name}`}
              value={statusKey}
              onChange={(e) => setStatusKey(e.target.value)}
            >
              <option value="">+ condição</option>
              {statuses.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.nome}
                </option>
              ))}
            </select>
            {statusKey && (
              <>
                <input
                  className="input"
                  inputMode="numeric"
                  placeholder="rod."
                  aria-label="Rodadas"
                  value={rounds}
                  onChange={(e) => setRounds(e.target.value.replace(/[^\d]/g, ''))}
                />
                <button type="submit" className="vg-btn vg-btn-secondary vg-btn-sm">
                  Pôr
                </button>
              </>
            )}
          </form>
        </div>
      </div>
      <div className="combat-cell-side">
        <DamageBox
          name={entry.name}
          busy={busy}
          onApply={(n) =>
            void run(() =>
              actions.hurtEnemy(
                entry,
                entry.hp_max !== null ? Math.min(entry.hp_max, hp - n) : hp - n,
              ),
            )
          }
        />
        <div className="row-wrap">
          <button
            type="button"
            className="vg-btn vg-btn-secondary vg-btn-sm"
            aria-pressed={entry.hidden}
            title="Oculto: os jogadores não veem este inimigo na ordem"
            onClick={() => void actions.updateEntry(entry.id, { hidden: !entry.hidden })}
          >
            {entry.hidden ? 'Mostrar' : 'Ocultar'}
          </button>
          <button
            type="button"
            className="vg-btn vg-btn-secondary vg-btn-sm"
            onClick={() => void actions.updateEntry(entry.id, { defeated: !entry.defeated })}
          >
            {entry.defeated ? 'Voltou' : 'Derrotado'}
          </button>
          <button
            type="button"
            className="vg-btn vg-btn-secondary vg-btn-sm"
            onClick={() => void actions.duplicate(entry)}
          >
            Duplicar
          </button>
          <button
            type="button"
            className="vg-btn vg-btn-ghost is-danger vg-btn-sm"
            aria-label={`Remover ${entry.name}`}
            onClick={() => void run(() => actions.remove(entry.id))}
          >
            <Icon name="trash" size={16} />
          </button>
        </div>
      </div>
    </li>
  );
}

function EnemyForm({ busy, onAdd }: { busy: boolean; onAdd: (e: NewEnemy) => void }) {
  const [name, setName] = useState('');
  const [hp, setHp] = useState('');
  const [agi, setAgi] = useState('');
  const [nivel, setNivel] = useState('');
  const [count, setCount] = useState('1');
  const [hidden, setHidden] = useState(false);
  const [ficha, setFicha] = useState<EnemySheet | undefined>(undefined);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const { sheets } = useNpcSheets();
  const { statuses } = useGameLists();
  const num = (s: string) => (s.trim() === '' ? null : Number(s));

  /** Fills the form from one of the GM's NPC sheets (a template: every copy is independent). */
  async function fromNpcSheet(id: string) {
    if (!id || !supabase) return;
    setLoadingSheet(true);
    setSheetError(null);
    const { data, error } = await supabase
      .from('characters')
      .select('id, name, data')
      .eq('id', id)
      .single();
    setLoadingSheet(false);
    if (error || !data) {
      setSheetError(error?.message ?? 'Ficha não encontrada');
      return;
    }
    const e = enemyFromNpcSheet(data as { id: string; name: string; data: unknown }, statuses);
    setName(e.name);
    setHp(String(e.hp));
    setAgi(String(e.agi));
    setNivel(String(e.nivel));
    setFicha(e.ficha);
  }

  function fromBestiary(e: CompendiumEntry) {
    if (e.kind !== 'persona') return;
    const d = e.dados;
    setName(e.nome);
    setHp(d.pv !== undefined ? String(d.pv) : '');
    setAgi(d.atributos?.AGI !== undefined ? String(d.atributos.AGI) : '');
    setNivel(d.nivel !== undefined ? String(d.nivel) : '');
    setFicha({
      tipos: d.tipos ?? [],
      resistencias: d.resistencias ?? {},
      atributos: (d.atributos ?? {}) as Record<string, number>,
      habilidades: (d.habilidades ?? []).map((h) => ({ nome: h.nome, texto: h.texto })),
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd({
      name,
      count: Math.max(1, Math.min(10, num(count) ?? 1)),
      hp: num(hp),
      agi: num(agi) ?? 0,
      nivel: num(nivel),
      hidden,
      ficha,
    });
    setName('');
    setFicha(undefined);
  }

  const digits = (set: (s: string) => void) => (e: { target: { value: string } }) =>
    set(e.target.value.replace(/[^\d]/g, ''));

  return (
    <section className="card">
      <div className="combat-enemy-head">
        <h2 className="card-title">Adicionar inimigos</h2>
        <div className="combat-enemy-sources">
          <CompendiumPicker
            kinds={['persona']}
            label="Do bestiário"
            title="Sombra do bestiário"
            pickLabel="Usar"
            closeOnPick
            onPick={fromBestiary}
          />
          {sheets && sheets.length > 0 && (
            <select
              className="input combat-npc-pick"
              aria-label="Da ficha de NPC"
              value=""
              disabled={loadingSheet}
              onChange={(e) => void fromNpcSheet(e.target.value)}
            >
              <option value="">{loadingSheet ? 'Carregando…' : 'Da ficha de NPC…'}</option>
              {sheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      {sheetError && <p className="form-error">{sheetError}</p>}
      {ficha?.fichaNpc ? (
        <p className="hint">
          Da ficha de NPC: cada cópia começa com o PV cheio e tem PV e condições próprios; a ficha
          não muda. Ajuste a quantidade e clique em Adicionar.
        </p>
      ) : (
        ficha && (
          <p className="hint">
            Do bestiário: {ficha.tipos.join(', ') || 'sem Tipos'} · {ficha.habilidades.length}{' '}
            habilidade(s). Ajuste a quantidade e clique em Adicionar.
          </p>
        )
      )}
      <form className="combat-enemy-form" onSubmit={submit}>
        <label className="label">
          Nome
          <input
            className="input"
            value={name}
            maxLength={70}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="label">
          PV
          <input className="input" inputMode="numeric" value={hp} onChange={digits(setHp)} />
        </label>
        <label className="label">
          AGI
          <input className="input" inputMode="numeric" value={agi} onChange={digits(setAgi)} />
        </label>
        <label className="label">
          Nível
          <input className="input" inputMode="numeric" value={nivel} onChange={digits(setNivel)} />
        </label>
        <label className="label">
          Quantos
          <input className="input" inputMode="numeric" value={count} onChange={digits(setCount)} />
        </label>
        <label className="dice-check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          Oculto dos jogadores
        </label>
        <button
          type="submit"
          className="vg-btn vg-btn-primary vg-btn-md"
          disabled={busy || !name.trim()}
        >
          Adicionar
        </button>
      </form>
    </section>
  );
}

const RES_LABEL: Record<string, string> = Object.fromEntries(
  RESISTANCE_KEYS.map((r) => [r.key, r.label]),
);

/** The bestiary data of an enemy: attributes, interactions, skills. */
function EnemySheetView({ s }: { s: EnemySheet }) {
  const res = Object.entries(s.resistencias);
  return (
    <div className="combat-sheet">
      <div>
        {Object.entries(s.atributos)
          .map(([k, v]) => `${k} ${v}`)
          .join(' · ')}
        {s.tipos.length > 0 && ` · Tipos: ${s.tipos.join(', ')}`}
      </div>
      {res.length > 0 && (
        <div>
          {res.map(([k, v]) => (
            <span key={k} className={`chip chip-res res-${v}`}>
              {v} {RES_LABEL[k] ?? k}
            </span>
          ))}
        </div>
      )}
      <ul className="plain-list">
        {s.habilidades.map((h) => (
          <li key={h.nome}>
            <strong>{h.nome}</strong>
            {h.texto ? `: ${h.texto}` : ''}
          </li>
        ))}
      </ul>
      {s.fichaNpc && (
        <div>
          <SheetLink id={s.fichaNpc} />
        </div>
      )}
    </div>
  );
}
