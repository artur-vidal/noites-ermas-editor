import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, Icon, Meter, Stamp, type StampTone } from '../../ui';
import { cx } from '../../ui/cx';
import { useGameLists } from '../campaign/gameListsContext';
import { derive } from '../sheet/derived';
import { normalizeSheet, RESISTANCE_KEYS } from '../sheet/schema';
import { sheetHref } from '../sheet/sheetRoute';
import type { PartyRow } from '../gm/useParty';
import { markersLeft, reduceDamage, type CombatEntry } from './combat';
import type { useCombatActions } from './useCombatActions';

export type Actions = ReturnType<typeof useCombatActions>;
export type Run = (fn: () => Promise<string[] | void>) => Promise<void>;

/** Initiative, typed in place: saved when the field loses focus. */
export function InitInput({
  entry,
  actions,
  className,
}: {
  entry: CombatEntry;
  actions: Actions;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (entry.init === null ? '' : String(entry.init));
  return (
    <input
      className={cx('ct-init-input', className)}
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
    <>
      <form
        className="ct-dmg"
        aria-label={`Dano ou cura em ${name}`}
        onSubmit={(e) => {
          e.preventDefault();
          apply(1);
        }}
      >
        <input
          inputMode="numeric"
          aria-label={`Valor de dano ou cura para ${name}`}
          placeholder="0"
          value={v}
          onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ''))}
        />
        <Button
          variant="danger"
          size="sm"
          disabled={busy || !ok}
          title={preview !== null ? `Tira ${preview} PV` : undefined}
          onClick={() => apply(1)}
        >
          Dano
        </Button>
        <Button variant="secondary" size="sm" disabled={busy || !ok} onClick={() => apply(-1)}>
          Cura
        </Button>
      </form>
      {rd !== undefined && rd > 0 && (
        <label className="ct-check ct-dmg-ignore">
          <input type="checkbox" checked={ignore} onChange={(e) => setIgnore(e.target.checked)} />
          Ignorar resistência (RD {rd})
        </label>
      )}
    </>
  );
}

/** Title block of the panel: who it is, the way back to the turn, and the initiative. */
function PanelHead({
  eyebrow,
  entry,
  actions,
  showInit,
  onFollowTurn,
}: {
  eyebrow: string;
  entry: CombatEntry;
  actions: Actions;
  showInit: boolean;
  onFollowTurn?: () => void;
}) {
  return (
    <header className="ct-p-head">
      <div>
        <p className="ct-p-eyebrow">{eyebrow}</p>
        <h2 className="ct-p-title">{entry.name}</h2>
        {onFollowTurn && (
          <button type="button" className="ct-follow" onClick={onFollowTurn}>
            <Icon name="chevron-left" size={16} />
            voltar para quem está na vez
          </button>
        )}
      </div>
      {showInit && (
        <label className="ct-p-init">
          ini
          <InitInput entry={entry} actions={actions} />
        </label>
      )}
    </header>
  );
}

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="ct-p-sec" aria-label={title}>
      <h3 className="ct-p-h">
        {title}
        {aside}
      </h3>
      {children}
    </section>
  );
}

interface PanelProps {
  entry: CombatEntry;
  isTurn: boolean;
  showInit: boolean;
  busy: boolean;
  run: Run;
  actions: Actions;
  onFollowTurn?: () => void;
}

/** A character in the fight: their sheet's numbers at hand, damage and healing. */
export function PcPanel({
  entry,
  row,
  isTurn,
  showInit,
  busy,
  run,
  actions,
  onFollowTurn,
}: PanelProps & { row: PartyRow | null }) {
  const { statuses } = useGameLists();
  const remove = (
    <Button
      variant="ghost"
      size="sm"
      icon="trash"
      className="is-danger"
      aria-label={`Tirar ${entry.name} do combate`}
      onClick={() => void run(() => actions.remove(entry.id))}
    >
      Tirar
    </Button>
  );
  if (!row) {
    return (
      <aside className="ct-panel" aria-label={`Painel de ${entry.name}`}>
        <PanelHead eyebrow="Jogador" entry={entry} actions={actions} showInit={showInit} />
        <p className="small">A ficha deste personagem não está disponível.</p>
        <footer className="ct-p-foot">
          <span className="ct-grow" />
          {remove}
        </footer>
      </aside>
    );
  }
  const sheet = normalizeSheet(row.data);
  const d = derive(sheet, statuses);
  const v = sheet.ficha.vitais;
  const pv = v.pvAtual ?? d.pvMax;
  const en = v.energiaAtual ?? d.energiaMax;
  const name = sheet.ficha.identidade.personagem || row.name;
  const active = d.activePersonaIndex;
  const persona = active !== null ? sheet.personas[active]?.nome : undefined;
  const roundsOf = (id: string) => sheet.ficha.status.find((x) => x.id === id)?.rodadas ?? null;
  const buffs = sheet.ficha.buffs.filter((b) => b.ativo);
  const markers = markersLeft(v.marcadores);
  return (
    <aside className={cx('ct-panel', isTurn && 'is-turn')} aria-label={`Painel de ${name}`}>
      <PanelHead
        eyebrow={['Jogador', sheet.ficha.identidade.classe, persona].filter(Boolean).join(' · ')}
        entry={{ ...entry, name }}
        actions={actions}
        showInit={showInit}
        onFollowTurn={onFollowTurn}
      />
      <Meter label="PV" value={pv} max={d.pvMax} marks={markers} />
      <DamageBox
        name={name}
        busy={busy}
        rd={d.reducaoDano}
        onApply={(n, ignore) => void run(() => actions.hurtCharacter(entry, n, ignore))}
      />
      {d.inDeathsDoor && (
        <div className="ct-doors">
          <p>
            Portas da Morte · marcadores {markers}/3. Role no começo do turno: passou da VIT (
            {d.attr.VIT.total}), perde um marcador.
          </p>
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon="dice"
              disabled={busy}
              onClick={() => void run(() => actions.deathsDoor(entry))}
            >
              Rolar 1d12 (perde se &gt; {d.attr.VIT.total})
            </Button>
          </div>
        </div>
      )}
      <Section title="Recursos">
        <Meter label="Energia" tone="tide" compact value={en} max={d.energiaMax} />
        <p className="ct-stats">
          <span>
            Sorte <b>{v.cargasSorte ?? 0}</b>
          </span>
          <span>
            RD <b>{d.reducaoDano}</b>
          </span>
          <span>
            AGI <b>{d.attr.AGI.total}</b>
          </span>
        </p>
      </Section>
      {(d.statuses.length > 0 || buffs.length > 0) && (
        <Section title="Efeitos" aside={<span className="ct-p-aside">mudam na ficha</span>}>
          <div className="ct-p-chips">
            {d.statuses.map((s) => (
              <span key={s.id} className="ct-pchip is-ro">
                {s.def.nome}
                {roundsOf(s.id) !== null ? ` (${roundsOf(s.id)})` : ''}
              </span>
            ))}
            {buffs.map((b) => (
              <span
                key={b.id}
                className={cx('ct-pchip is-ro', (b.valor ?? 0) < 0 ? 'is-debuff' : 'is-buff')}
              >
                {b.nome || b.alvo} {(b.valor ?? 0) > 0 ? '+' : ''}
                {b.valor}
                {b.duracao !== null ? ` (${b.duracao})` : ''}
              </span>
            ))}
          </div>
        </Section>
      )}
      <footer className="ct-p-foot">
        <Link to={`/ficha/${row.id}/combate`} className="vg-btn vg-btn-ghost vg-btn-sm">
          <Icon name="sheet" size={16} />
          <span className="vg-btn-label">Abrir ficha</span>
        </Link>
        <span className="ct-grow" />
        {remove}
      </footer>
    </aside>
  );
}

const RES_LABEL: Record<string, string> = Object.fromEntries(
  RESISTANCE_KEYS.map((r) => [r.key, r.label]),
);

const RES_TONE: Record<string, StampTone> = {
  Fraco: 'blood',
  Absorve: 'ember',
  Resiste: 'tide',
  Anula: 'tide',
  Reflete: 'tide',
};

/** An enemy: HP, conditions, its sheet (from the bestiary or an NPC sheet), and its switches. */
export function EnemyPanel({
  entry,
  isTurn,
  showInit,
  busy,
  run,
  actions,
  onFollowTurn,
  onRoll,
}: PanelProps & { onRoll: () => void }) {
  const { statuses } = useGameLists();
  const [statusKey, setStatusKey] = useState('');
  const [rounds, setRounds] = useState('');
  const list = entry.data.status ?? [];
  const hp = entry.hp ?? entry.hp_max ?? 0;
  const s = entry.data.ficha;
  const res = Object.entries(s?.resistencias ?? {}).filter(([, v]) => v);

  function addStatus(e: FormEvent) {
    e.preventDefault();
    const def = statuses.find((x) => x.key === statusKey);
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

  const eyebrow = [
    'Inimigo',
    s?.fichaNpc ? 'ficha de NPC' : s ? 'do bestiário' : '',
    entry.data.nivel ? `Nv. ${entry.data.nivel}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <aside className={cx('ct-panel', isTurn && 'is-turn')} aria-label={`Painel de ${entry.name}`}>
      <PanelHead
        eyebrow={eyebrow}
        entry={entry}
        actions={actions}
        showInit={showInit}
        onFollowTurn={onFollowTurn}
      />
      {entry.hp_max !== null && <Meter label="PV" value={hp} max={entry.hp_max} />}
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

      <Section title="Condições">
        {list.length > 0 && (
          <div className="ct-p-chips">
            {list.map((c) => (
              <span key={c.id} className="ct-pchip">
                {c.nome}
                {c.rodadas !== null ? ` (${c.rodadas})` : ''}
                <button
                  type="button"
                  className="ct-pchip-x"
                  aria-label={`Tirar ${c.nome}`}
                  onClick={() =>
                    void actions.updateEntry(entry.id, {
                      data: { ...entry.data, status: list.filter((x) => x.id !== c.id) },
                    })
                  }
                >
                  <Icon name="close" size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        <form className="ct-addc" onSubmit={addStatus}>
          <select
            aria-label={`Condição para ${entry.name}`}
            value={statusKey}
            onChange={(e) => setStatusKey(e.target.value)}
          >
            <option value="">+ condição</option>
            {statuses.map((x) => (
              <option key={x.key} value={x.key}>
                {x.nome}
              </option>
            ))}
          </select>
          {statusKey && (
            <>
              <input
                inputMode="numeric"
                placeholder="rod."
                aria-label="Rodadas"
                value={rounds}
                onChange={(e) => setRounds(e.target.value.replace(/[^\d]/g, ''))}
              />
              <Button type="submit" variant="secondary" size="sm">
                Pôr
              </Button>
            </>
          )}
        </form>
      </Section>

      {s && (
        <Section title="Ficha">
          {(res.length > 0 || s.tipos.length > 0) && (
            <div className="ct-stamps">
              {res.map(([k, v]) => (
                <Stamp key={k} tone={RES_TONE[v] ?? 'neutral'}>
                  {v}: {RES_LABEL[k] ?? k}
                </Stamp>
              ))}
            </div>
          )}
          {(Object.keys(s.atributos).length > 0 || s.tipos.length > 0) && (
            <p className="ct-attrs">
              {[
                ...Object.entries(s.atributos).map(([k, v]) => `${k} ${v}`),
                s.tipos.length > 0 ? `Tipos: ${s.tipos.join(', ')}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {s.habilidades.length > 0 && (
            <ul className="ct-skills">
              {s.habilidades.map((h) => (
                <li key={h.nome}>
                  <b>{h.nome}</b>
                  {h.texto ? `: ${h.texto}` : ''}
                </li>
              ))}
            </ul>
          )}
          <div className="ct-btns">
            <Button variant="secondary" size="sm" icon="dice" onClick={onRoll}>
              Rolar dano
            </Button>
            {s.fichaNpc && (
              <Link
                to={sheetHref(s.fichaNpc, 'ficha', true)}
                className="vg-btn vg-btn-ghost vg-btn-sm"
              >
                <Icon name="sheet" size={16} />
                <span className="vg-btn-label">Abrir ficha de NPC</span>
              </Link>
            )}
          </div>
        </Section>
      )}

      <footer className="ct-p-foot">
        <label className="ct-check">
          <input
            type="checkbox"
            checked={entry.hidden}
            onChange={(e) => void actions.updateEntry(entry.id, { hidden: e.target.checked })}
          />
          Oculto
        </label>
        <label className="ct-check">
          <input
            type="checkbox"
            checked={entry.defeated}
            onChange={(e) => void actions.updateEntry(entry.id, { defeated: e.target.checked })}
          />
          Derrotado
        </label>
        <span className="ct-foot-acts">
          <Button variant="ghost" size="sm" onClick={() => void actions.duplicate(entry)}>
            Duplicar
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            className="is-danger"
            aria-label={`Tirar ${entry.name} do combate`}
            onClick={() => void run(() => actions.remove(entry.id))}
          >
            Tirar
          </Button>
        </span>
      </footer>
    </aside>
  );
}
