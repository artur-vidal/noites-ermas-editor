import { memo, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import { outcomeOf, rollTitle, type RollKind, type RollRow } from '../../rules/dice';
import { Icon } from '../../ui';
import { useDiceActions } from './diceContext';
import { DieFace } from './DieFace';

const LUCK_AFTER: RollKind[] = ['acerto', 'esquiva', 'teste', 'livre'];
const LUCK_WINDOW_MS = 15 * 60 * 1000;

// One formatter for every card (building one per call is the slow part of toLocaleTimeString).
const TIME = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

function time(at: string): string {
  return TIME.format(new Date(at));
}

export function OutcomeBadge({ row }: { row: RollRow }) {
  const o = outcomeOf(row);
  if (!o) return null;
  if (o.kind === 'death') {
    return (
      <span className={`roll-badge ${o.ok ? 'ok' : 'bad'}`}>
        {o.ok ? 'Resistiu' : 'Perde um marcador'}
      </span>
    );
  }
  if (o.kind === 'crit') {
    return (
      <span className={`roll-badge ${o.ok ? 'ok' : 'bad'}`}>
        {o.ok ? 'Crítico! Dano em dobro' : 'Sem crítico'}
      </span>
    );
  }
  const by = Math.abs(o.by);
  return (
    <span className={`roll-badge ${o.ok ? 'ok' : 'bad'}`}>
      {o.ok ? (by === 0 ? 'Sucesso, no limite' : `Sucesso por ${by}`) : `Falha por ${by}`}
    </span>
  );
}

/** The dice of a roll, in order; subtracted dice in red, Luck dice in gold. */
export function RollDice({ row, size = 'sm' }: { row: RollRow; size?: 'sm' | 'md' | 'lg' }) {
  const flatLuck = row.luck > 0 && (row.kind === 'teste' || row.kind === 'livre');
  return (
    <div className="roll-dice">
      {row.dice.flatMap((t, i) =>
        t.values.map((v, j) => (
          <DieFace
            key={`${i}-${j}`}
            sides={t.sides}
            value={v}
            negative={t.sign < 0}
            tag={t.tag}
            size={size}
          />
        )),
      )}
      {row.modifier !== 0 && (
        <span className="roll-mod">
          {row.modifier > 0 ? '+' : '−'} {Math.abs(row.modifier)}
        </span>
      )}
      {flatLuck && <span className="roll-mod tag-sorte">+ {row.luck} sorte</span>}
    </div>
  );
}

/** Memoized: the log re-renders on every roll, but a card only when its own row changes. */
export const RollCard = memo(function RollCard({ row }: { row: RollRow }) {
  const { profile } = useAuth();
  const { addLuck } = useDiceActions();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = row.user_id === profile?.id || profile?.role === 'gm';
  // Date.now() only decides whether to offer the button; the server checks the real window.
  const [now] = useState(() => Date.now());
  const canLuck =
    mine &&
    row.character_id !== null &&
    LUCK_AFTER.includes(row.kind) &&
    now - new Date(row.at).getTime() < LUCK_WINDOW_MS;

  async function luck() {
    setBusy(true);
    setError(await addLuck(row.id, 1));
    setBusy(false);
  }

  return (
    <li className={`roll-card ${row.secret ? 'is-secret' : ''}`}>
      <div className="roll-card-head">
        <span className="roll-who">
          {row.character_name ? (
            <>
              <strong>{row.character_name}</strong> <span className="hint">· {row.who}</span>
            </>
          ) : (
            <strong>{row.who}</strong>
          )}
        </span>
        <span className="hint">
          {row.secret && <span className="roll-secret">secreta · </span>}
          {time(row.at)}
        </span>
      </div>
      <div className="roll-card-body">
        <div className="roll-card-what">
          <span className="roll-title">{rollTitle(row)}</span>
          <RollDice row={row} />
        </div>
        <span className="roll-total">{row.total}</span>
      </div>
      <div className="roll-card-foot">
        <OutcomeBadge row={row} />
        {row.kind === 'critico' && row.luck > 0 && (
          <span className="hint">gastou {row.luck} Carga</span>
        )}
        {canLuck && (
          <button
            type="button"
            className="vg-btn vg-btn-secondary vg-btn-sm"
            disabled={busy}
            onClick={() => void luck()}
            title={
              row.kind === 'acerto' || row.kind === 'esquiva'
                ? 'Gastar 1 Carga de Sorte: +1d6'
                : 'Gastar 1 Carga de Sorte: +1'
            }
          >
            <Icon name="dice" size={20} />+ Carga de Sorte
          </button>
        )}
        {error && <span className="form-error">{error}</span>}
      </div>
    </li>
  );
});
