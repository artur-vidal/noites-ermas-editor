import { useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../app/auth/context';
import { useDice } from '../dice/diceContext';
import { useCombat } from './combatContext';
import './combat.css';

/** Shown to everyone while a fight is on: round, whose turn, the order. */
export function CombatBanner() {
  const { state, myCharacterIds } = useCombat();
  const isGm = useAuth().profile?.role === 'gm';
  const { setOpen: openDice } = useDice();
  const [expanded, setExpanded] = useState(false);
  if (!state?.active) return null;

  const order = state.public_order;
  const current = order.find((e) => e.id === state.turn);
  const mine = (id: string | null) => id !== null && myCharacterIds.includes(id);
  const myTurn = !isGm && current !== undefined && mine(current.character_id);
  const mustRoll =
    !isGm && state.round === 0 && order.some((e) => mine(e.character_id) && e.init === null);

  return (
    <section
      className={`combat-banner ${myTurn ? 'is-mine' : ''}`}
      aria-label="Combate em andamento"
    >
      <div className="combat-banner-row">
        <span className="combat-banner-title">⚔ Combate</span>
        <span>
          {state.round === 0 ? (
            'Rolagem de iniciativa'
          ) : (
            <>
              Rodada {state.round} ·{' '}
              {myTurn ? (
                <strong>É a sua vez!</strong>
              ) : (
                <>
                  Vez de <strong>{current?.name ?? 'um inimigo'}</strong>
                </>
              )}
            </>
          )}
        </span>
        <span className="combat-banner-actions">
          {mustRoll && (
            <button type="button" className="btn btn-xs" onClick={() => openDice(true)}>
              Rolar iniciativa
            </button>
          )}
          {isGm && (
            <Link to="/mestre/combate" className="btn-ghost btn-xs combat-banner-link">
              Rastreador
            </Link>
          )}
          <button
            type="button"
            className="btn-ghost btn-xs"
            aria-expanded={expanded}
            onClick={() => setExpanded((x) => !x)}
          >
            {expanded ? 'Esconder ordem' : 'Ver ordem'}
          </button>
        </span>
      </div>
      {mustRoll && (
        <p className="hint">
          Clique em Iniciativa na sua ficha ou use os Dados; o resultado entra na ordem sozinho.
        </p>
      )}
      {expanded && (
        <ol className="combat-banner-order">
          {order.map((e) => (
            <li
              key={e.id}
              className={[
                e.id === state.turn ? 'is-turn' : '',
                e.defeated ? 'is-defeated' : '',
                mine(e.character_id) ? 'is-mine' : '',
              ].join(' ')}
            >
              <span className="combat-banner-init">{e.init ?? '—'}</span>
              {e.name}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
