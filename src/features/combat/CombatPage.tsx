import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { groupChips, type Chip } from './chips';
import {
  BottomSheet,
  Button,
  EmptyState,
  Icon,
  Loading,
  SkeletonHead,
  SkeletonRows,
  SkeletonSheet,
  Tip,
  useConfirm,
} from '../../ui';
import { cx } from '../../ui/cx';
import { PHONE, useMediaQuery } from '../../ui/useMediaQuery';
import { useGameLists } from '../campaign/gameListsContext';
import { useDiceActions } from '../dice/diceContext';
import { derive } from '../sheet/derived';
import { normalizeSheet } from '../sheet/schema';
import { useParty, type PartyRow } from '../gm/useParty';
import { markersLeft, sortEntries, type CombatEntry } from './combat';
import { useCombat } from './combatContext';
import { useCombatActions } from './useCombatActions';
import { EnemyPanel, InitInput, PcPanel, type Actions, type Run } from './CombatPanel';
import { EnemyForm } from './EnemyForm';
import '../sheet/sheet.css';
import '../gm/party.css';
import './combat.css';
import './combat-page.css';

/**
 * GM: initiative order, turns, enemy HP, Death's Door. Players see the order in a banner.
 * Each combatant is one quiet line; everything you can do to one lives in the side panel,
 * which follows whoever has the turn unless the GM picks another line.
 */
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
  /**
   * The line the GM picked (`id: null`: the panel was emptied by a click on the background).
   * It lasts until the turn moves; then the panel follows the turn again.
   */
  const [picked, setPicked] = useState<{ id: string | null; turn: string | null } | null>(null);
  const [adding, setAdding] = useState(false);
  // Phones: the panel is a bottom sheet, opened by a line (or the peek bar) and closed by hand.
  const phone = useMediaQuery(PHONE);
  const [sheetOpen, setSheetOpen] = useState(false);
  const turnRef = useRef<string | null>(null);
  useEffect(() => {
    turnRef.current = state?.turn ?? null;
  });
  // A click on the page's background (not on a line, the panel, the turn strip or any
  // control) empties the panel.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t?.closest('.shell-main')) return;
      if (t.closest(BACKGROUND_EXCEPT)) return;
      setPicked({ id: null, turn: turnRef.current });
      setAdding(false);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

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
  const running = state.active && state.round > 0;
  const choosing = state.active && state.round === 0;
  const phase = !state.active ? 'Sem combate' : choosing ? 'Iniciativa' : `Rodada ${state.round}`;
  const current = running ? (order.find((e) => e.id === state.turn) ?? null) : null;
  const mine = picked && picked.turn === (state.turn ?? null) ? picked : null;
  const emptied = mine?.id === null;
  const selected = emptied ? null : (order.find((e) => e.id === mine?.id) ?? current);
  const showForm = adding || (!selected && !emptied);
  const pick = (id: string) => {
    setPicked({ id, turn: state.turn ?? null });
    setAdding(false);
    if (phone) setSheetOpen(true);
  };
  const followTurn =
    current && selected && selected.id !== current.id ? () => setPicked(null) : undefined;

  const panel =
    !showForm && !selected ? (
      <aside className="ct-panel is-empty" aria-label="Painel vazio">
        <p>Clique em alguém da lista para ver e mexer aqui.</p>
        {current && (
          <button type="button" className="ct-follow" onClick={() => setPicked(null)}>
            <Icon name="chevron-left" size={16} />
            voltar para quem está na vez
          </button>
        )}
      </aside>
    ) : showForm ? (
      <EnemyForm
        busy={busy}
        onAdd={(e) => void run(() => actions.addEnemies(e))}
        onClose={selected ? () => setAdding(false) : undefined}
      />
    ) : selected!.kind === 'pc' ? (
      <PcPanel
        key={selected!.id}
        entry={selected!}
        row={actions.rowOf(selected!.character_id)}
        isTurn={selected!.id === current?.id}
        showInit={running}
        busy={busy}
        run={run}
        actions={actions}
        onFollowTurn={followTurn}
      />
    ) : (
      <EnemyPanel
        key={selected!.id}
        entry={selected!}
        isTurn={selected!.id === current?.id}
        showInit={running}
        busy={busy}
        run={run}
        actions={actions}
        onFollowTurn={followTurn}
        onRoll={() => openDice(true)}
      />
    );

  const endFight = async () => {
    const ok = await confirm({
      title: 'Encerrar o combate?',
      body: 'A lista de inimigos é apagada.',
      tone: 'danger',
      confirmLabel: 'Encerrar',
    });
    if (ok) void run(() => actions.end({ resetUses }));
  };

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

      <div className="ct-page">
        {!state.active ? (
          <section className="ct-turn is-prep" aria-label="Preparar combate">
            <div className="ct-turn-who">
              <h2 className="ct-turn-name">Preparar combate</h2>
              {!rows ? (
                <p className="ct-turn-sum">Carregando personagens…</p>
              ) : (
                <>
                  <fieldset className="ct-pick-pcs">
                    <legend className="ct-turn-sum">Personagens no combate</legend>
                    {outside.map((r) => (
                      <label key={r.id} className="ct-check">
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
                      <p className="ct-turn-sum">Todos já estão na lista abaixo.</p>
                    )}
                  </fieldset>
                  <label className="ct-check">
                    <input
                      type="checkbox"
                      checked={topUpLuck}
                      onChange={(e) => setTopUpLuck(e.target.checked)}
                    />
                    Completar Cargas de Sorte até a SOR (temporárias: somem no fim)
                  </label>
                </>
              )}
            </div>
            <div className="ct-turn-acts">
              <Button
                disabled={busy || !rows}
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
              </Button>
              <Tip label="Ajuda: como a luta começa">
                Os jogadores recebem um aviso para rolar a iniciativa; o resultado entra aqui
                sozinho. Dá para adicionar inimigos antes ou durante a luta.
              </Tip>
            </div>
          </section>
        ) : (
          <TurnStrip
            choosing={choosing}
            round={state.round}
            order={order}
            current={current}
            summary={current ? turnSummary(current, actions) : ''}
            busy={busy}
            tick={tick}
            resetUses={resetUses}
            onTick={setTick}
            onResetUses={setResetUses}
            onRollEnemies={() => void run(actions.rollEnemyInitiative)}
            onBegin={() => void run(() => actions.next(false))}
            onBack={() => void run(actions.back)}
            onNext={() => void run(() => actions.next(tick))}
            onDice={() => openDice(true)}
            onEnd={() => void endFight()}
          />
        )}

        <div className="ct-cols">
          <section className="ct-list" aria-label="Combatentes">
            <div className="ct-list-head">
              <h2 className="heading sheet-h">Ordem de iniciativa</h2>
              <Button
                variant="secondary"
                size="sm"
                icon="plus"
                aria-pressed={showForm}
                onClick={() => {
                  setAdding(true);
                  if (phone) setSheetOpen(true);
                }}
              >
                Inimigos
              </Button>
            </div>
            {order.length === 0 ? (
              <EmptyState icon="combat" title="Ninguém ainda.">
                Escolha os personagens e adicione inimigos ao lado.
              </EmptyState>
            ) : (
              <ol className="ct-order" aria-label="Ordem de iniciativa">
                {order.map((e) => (
                  <CombatRow
                    key={e.id}
                    entry={e}
                    row={e.kind === 'pc' ? actions.rowOf(e.character_id) : null}
                    isTurn={e.id === current?.id}
                    selected={!showForm && e.id === selected?.id}
                    editInit={!running}
                    busy={busy}
                    run={run}
                    actions={actions}
                    onPick={() => pick(e.id)}
                  />
                ))}
              </ol>
            )}
            {state.active && outside.length > 0 && (
              <div className="ct-outside">
                <span className="ct-outside-label">fora da luta:</span>
                {outside.map((r) => (
                  <Button
                    key={r.id}
                    variant="ghost"
                    size="sm"
                    icon="plus"
                    disabled={busy}
                    onClick={() => void run(() => actions.addCharacters([r], topUpLuck))}
                  >
                    {characterName(r)}
                  </Button>
                ))}
              </div>
            )}
            {log.length > 0 && (
              <details className="ct-log">
                <summary>Registro do combate ({log.length})</summary>
                <ul aria-label="Registro do combate">
                  {log.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </details>
            )}
          </section>
          {!phone && panel}
        </div>
      </div>
      {phone && (showForm || selected) && (
        <>
          {/* Collapsed: who the panel is about, one tap from opening it. In body: the page's
              rise animation would make it fixed to the page instead of the screen. */}
          {!sheetOpen &&
            createPortal(
              <button type="button" className="ct-peek" onClick={() => setSheetOpen(true)}>
                <span className="ct-peek-text">
                  <b>{showForm ? 'Adicionar inimigos' : selected!.name}</b>
                  <span className="small">
                    {showForm
                      ? 'Toque para abrir'
                      : selected!.id === current?.id
                        ? 'na vez · toque para abrir o painel'
                        : 'toque para abrir o painel'}
                  </span>
                </span>
                <Icon name="chevron-up" size={20} />
              </button>,
              document.body,
            )}
          <BottomSheet
            open={sheetOpen}
            onClose={() => setSheetOpen(false)}
            label={showForm ? 'Adicionar inimigos' : selected!.name}
            aboveBar
          >
            {panel}
          </BottomSheet>
        </>
      )}
    </>
  );
}

/** What a click may land on without emptying the panel. */
const BACKGROUND_EXCEPT = [
  '.ct-row',
  '.ct-panel',
  '.ct-turn',
  '.ct-menu',
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'summary',
  'label',
  'dialog',
  '[role="dialog"]',
  '[role="alertdialog"]',
].join(', ');

/** "Vez de X" with the turn buttons; the fight's options sit behind "⋯". */
function TurnStrip({
  choosing,
  round,
  order,
  current,
  summary,
  busy,
  tick,
  resetUses,
  onTick,
  onResetUses,
  onRollEnemies,
  onBegin,
  onBack,
  onNext,
  onDice,
  onEnd,
}: {
  choosing: boolean;
  round: number;
  order: CombatEntry[];
  current: CombatEntry | null;
  summary: string;
  busy: boolean;
  tick: boolean;
  resetUses: boolean;
  onTick: (v: boolean) => void;
  onResetUses: (v: boolean) => void;
  onRollEnemies: () => void;
  onBegin: () => void;
  onBack: () => void;
  onNext: () => void;
  onDice: () => void;
  onEnd: () => void;
}) {
  const waitingPcs = order.filter((e) => e.init === null && e.kind === 'pc');
  const waitingEnemies = order.filter((e) => e.init === null && e.kind === 'npc').length;
  const names = waitingPcs.map((e) => e.name);
  const listed =
    names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0];
  return (
    <section className={cx('ct-turn', choosing && 'is-prep')} aria-label="Turno">
      <div className="ct-turn-who">
        <p className="eyebrow ct-turn-eyebrow">
          {choosing ? 'Antes da rodada 1' : `Agora · rodada ${round}`}
        </p>
        <h2 className="ct-turn-name">
          {choosing
            ? names.length > 0
              ? `Faltam rolar: ${listed}`
              : 'Todos rolaram a iniciativa'
            : `Vez de ${current?.name ?? '—'}`}
        </h2>
        <p className="ct-turn-sum">
          {choosing
            ? `Quem rola na ficha entra aqui sozinho${
                waitingEnemies > 0 ? `; ${waitingEnemies} inimigo(s) ainda sem iniciativa` : ''
              }. Dá para digitar qualquer valor.`
            : summary}
        </p>
      </div>
      <div className="ct-turn-acts">
        {choosing ? (
          <>
            <Button
              variant="secondary"
              size="sm"
              icon="dice"
              disabled={busy || waitingEnemies === 0}
              onClick={onRollEnemies}
            >
              Rolar iniciativa dos inimigos
            </Button>
            <Button disabled={busy || order.length === 0} onClick={onBegin}>
              Começar a rodada 1
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="secondary"
              size="sm"
              icon="chevron-left"
              disabled={busy}
              onClick={onBack}
            >
              Voltar
            </Button>
            <Button iconEnd="chevron-right" disabled={busy} onClick={onNext}>
              Próximo turno
            </Button>
          </>
        )}
        <FightMenu
          busy={busy}
          tick={tick}
          resetUses={resetUses}
          onTick={onTick}
          onResetUses={onResetUses}
          onDice={onDice}
          onEnd={onEnd}
        />
      </div>
    </section>
  );
}

/** "⋯": the fight's switches, the dice and "Encerrar combate". Esc or a click outside closes it. */
function FightMenu({
  busy,
  tick,
  resetUses,
  onTick,
  onResetUses,
  onDice,
  onEnd,
}: {
  busy: boolean;
  tick: boolean;
  resetUses: boolean;
  onTick: (v: boolean) => void;
  onResetUses: (v: boolean) => void;
  onDice: () => void;
  onEnd: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Phones: a bottom sheet (a dropdown under the ⋯ ran off the left edge of the screen).
  const phone = useMediaQuery(PHONE);
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open || phone) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, phone]);
  const items = (
    <>
      <label className="ct-check">
        <input type="checkbox" checked={tick} onChange={(e) => onTick(e.target.checked)} />
        Descontar rodadas de buffs e condições no fim de cada turno
      </label>
      <label className="ct-check">
        <input
          type="checkbox"
          checked={resetUses}
          onChange={(e) => onResetUses(e.target.checked)}
        />
        Ao encerrar, recuperar poderes “por combate”
      </label>
      <hr />
      <Button
        variant="ghost"
        size="sm"
        icon="dice"
        onClick={() => {
          setOpen(false);
          onDice();
        }}
      >
        Abrir dados
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon="close"
        className="is-danger"
        disabled={busy}
        onClick={() => {
          setOpen(false);
          onEnd();
        }}
      >
        Encerrar combate
      </Button>
    </>
  );
  return (
    <div className="ct-menu-wrap" ref={box}>
      <button
        ref={toggle}
        type="button"
        className="ct-icon-btn"
        aria-label="Opções do combate"
        aria-expanded={open}
        onClick={() => setOpen((x) => !x)}
      >
        <Icon name="more" size={20} />
      </button>
      {phone ? (
        <BottomSheet open={open} onClose={() => setOpen(false)} label="Opções do combate" aboveBar>
          <div className="ct-menu is-sheet" role="group" aria-label="Opções do combate">
            <h2 className="ct-menu-title">Opções do combate</h2>
            {items}
          </div>
        </BottomSheet>
      ) : (
        open && (
          <div className="ct-menu" role="group" aria-label="Opções do combate">
            {items}
          </div>
        )
      )}
    </div>
  );
}

/** One combatant as a single line; the whole line selects it for the panel. */
function CombatRow({
  entry,
  row,
  isTurn,
  selected,
  editInit,
  busy,
  run,
  actions,
  onPick,
}: {
  entry: CombatEntry;
  row: PartyRow | null;
  isTurn: boolean;
  selected: boolean;
  editInit: boolean;
  busy: boolean;
  run: Run;
  actions: Actions;
  onPick: () => void;
}) {
  const { statuses } = useGameLists();
  let name = entry.name;
  let meta: string;
  let hp: number | null;
  let max: number | null;
  let danger = false;
  const chips: Chip[] = [];

  if (entry.kind === 'pc') {
    if (row) {
      const sheet = normalizeSheet(row.data);
      const d = derive(sheet, statuses);
      const v = sheet.ficha.vitais;
      name = sheet.ficha.identidade.personagem || row.name;
      hp = v.pvAtual ?? d.pvMax;
      max = d.pvMax;
      danger = d.inDeathsDoor;
      meta = `AGI ${d.attr.AGI.total} · RD ${d.reducaoDano} · Sorte ${v.cargasSorte ?? 0}`;
      if (d.inDeathsDoor) {
        chips.push({
          key: 'door',
          text: `Portas da Morte · ${markersLeft(v.marcadores)}/3`,
          tone: 'door',
        });
      }
      const roundsOf = (id: string) => sheet.ficha.status.find((x) => x.id === id)?.rodadas ?? null;
      for (const s of d.statuses) {
        const r = roundsOf(s.id);
        chips.push({
          key: s.id,
          text: `${s.def.nome}${r !== null ? ` (${r})` : ''}`,
          tone: 'cond',
        });
      }
      for (const b of sheet.ficha.buffs.filter((x) => x.ativo)) {
        const val = b.valor ?? 0;
        chips.push({
          key: b.id,
          text: `${b.nome || b.alvo} ${val > 0 ? '+' : ''}${b.valor}${b.duracao !== null ? ` (${b.duracao})` : ''}`,
          tone: val < 0 ? 'debuff' : 'buff',
        });
      }
    } else {
      meta = 'ficha indisponível';
      hp = null;
      max = null;
    }
  } else {
    hp = entry.hp ?? entry.hp_max;
    max = entry.hp_max;
    meta = [
      entry.data.nivel ? `Nv. ${entry.data.nivel}` : '',
      `AGI ${entry.agi}`,
      entry.defeated ? 'derrotado' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    for (const s of entry.data.status ?? []) {
      chips.push({
        key: s.id,
        text: `${s.nome}${s.rodadas !== null ? ` (${s.rodadas})` : ''}`,
        tone: 'cond',
      });
    }
  }

  const frac = hp !== null && max ? Math.max(0, Math.min(1, hp / max)) : 0;
  return (
    <li
      className={cx(
        'ct-row',
        isTurn && 'is-turn',
        selected && 'is-sel',
        entry.hidden && 'is-hidden',
        entry.defeated && 'is-down',
        danger && 'is-danger',
      )}
      aria-label={name}
      aria-current={isTurn ? 'true' : undefined}
    >
      <button
        type="button"
        className="ct-pick"
        aria-pressed={selected}
        aria-label={`Mostrar ${name} no painel`}
        onClick={onPick}
      />
      <div className="ct-init">
        {editInit ? (
          <>
            <InitInput entry={entry} actions={actions} />
            {entry.kind === 'pc' && entry.init === null && row && (
              <button
                type="button"
                className="ct-roll"
                disabled={busy}
                onClick={() => void run(() => actions.rollCharacterInitiative(entry))}
              >
                Rolar
              </button>
            )}
          </>
        ) : (
          <b>{entry.init ?? '—'}</b>
        )}
        {isTurn && <span className="ct-vez">vez</span>}
      </div>
      <div className="ct-who">
        <div className="ct-name-line">
          <span className="ct-name">{name}</span>
          {entry.hidden && <Icon name="eye-off" size={16} label="oculto dos jogadores" />}
        </div>
        <span className="ct-meta">
          <b className={entry.kind === 'pc' ? 'is-pc' : 'is-enemy'}>
            {entry.kind === 'pc' ? 'Jogador' : 'Inimigo'}
          </b>
          {/* Each item stays whole when a narrow row wraps the line. */}
          {meta.split(' · ').map((m) => (
            <span key={m}>
              {' '}
              <span className="ct-meta-i">· {m}</span>
            </span>
          ))}
        </span>
        {chips.length > 0 && (
          <div className="ct-chips">
            {groupChips(chips).map((c) => (
              <span key={c.key} className={`ct-chip is-${c.tone}`}>
                {c.text}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="ct-hp">
        {max !== null && hp !== null ? (
          <>
            <span className="ct-hp-v">
              <b>{hp}</b>/{max}
            </span>
            <span
              className="ct-bar"
              role="meter"
              aria-label={`PV de ${name}`}
              aria-valuemin={0}
              aria-valuemax={max}
              aria-valuenow={hp}
            >
              <i style={{ transform: `scaleX(${frac})` }} />
            </span>
          </>
        ) : (
          <span className="ct-hp-v">—</span>
        )}
      </div>
    </li>
  );
}

/** One line under "Vez de X": who they are and what they roll. */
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

function characterName(r: PartyRow): string {
  const s = normalizeSheet(r.data);
  return s.ficha.identidade.personagem || r.name;
}
