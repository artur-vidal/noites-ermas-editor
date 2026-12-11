import { Link } from 'react-router';
import { useAuth } from '../../app/auth/context';
import { Button, Icon, Note, Tip } from '../../ui';
import { useFlip } from '../../ui/motion';
import { useDice } from '../dice/diceContext';
import { useCombat } from './combatContext';
import './combat.css';

/**
 * Shown to everyone while a fight is on, across the top of every page: round, whose turn and
 * the whole order. It slides down when combat starts; the glow moves from name to name.
 */
export function CombatBanner() {
  const { state, myCharacterIds } = useCombat();
  const isGm = useAuth().profile?.role === 'gm';
  const { setOpen: openDice } = useDice();
  const order = state?.active ? state.public_order : [];
  const flipRef = useFlip(order.map((e) => e.id).join());
  if (!state?.active) return null;

  const currentIndex = order.findIndex((e) => e.id === state.turn);
  const current = order[currentIndex];
  const mine = (id: string | null) => id !== null && myCharacterIds.includes(id);
  const myTurn = !isGm && current !== undefined && mine(current.character_id);
  const mustRoll =
    !isGm && state.round === 0 && order.some((e) => mine(e.character_id) && e.init === null);
  // Whose turn comes next (skipping the defeated), to warn the player one turn ahead.
  const next =
    currentIndex < 0
      ? undefined
      : [...order.slice(currentIndex + 1), ...order.slice(0, currentIndex)].find(
          (e) => !e.defeated,
        );
  const meNext =
    !isGm && !myTurn && state.round > 0 && next !== undefined && mine(next.character_id);

  return (
    <section
      className={`combat-banner ${myTurn ? 'is-mine' : ''}`}
      aria-label="Combate em andamento"
    >
      <div className="combat-banner-title">
        <Icon name="combat" size={20} />
        <span className="eyebrow combat-banner-eyebrow">Combate</span>
        <span className="combat-banner-round">
          {state.round === 0 ? 'Rolagem de iniciativa' : `Rodada ${state.round}`}
        </span>
      </div>

      <ol className="combat-banner-order" aria-label="Ordem dos turnos">
        {order.map((e) => (
          <li
            key={e.id}
            ref={flipRef(e.id)}
            className={[
              'combat-turn',
              e.id === state.turn ? 'is-turn' : '',
              e.defeated ? 'is-defeated' : '',
              mine(e.character_id) ? 'is-mine' : '',
            ].join(' ')}
            aria-current={e.id === state.turn ? 'step' : undefined}
          >
            <b>{e.init ?? '—'}</b>
            {e.name}
          </li>
        ))}
      </ol>

      <div className="combat-banner-side">
        {state.round > 0 &&
          (myTurn ? (
            <Note tone="glow" write>
              É a sua vez!
            </Note>
          ) : meNext ? (
            <Note tone="ember" write>
              sua vez é a próxima
            </Note>
          ) : (
            <span className="small combat-banner-now">
              Vez de <strong>{current?.name ?? 'um inimigo'}</strong>
            </span>
          ))}
        {mustRoll && (
          <>
            <Button size="sm" icon="dice" onClick={() => openDice(true)}>
              Rolar iniciativa
            </Button>
            <Tip label="Ajuda: iniciativa">
              Clique em Iniciativa na sua ficha ou use os Dados; o resultado entra na ordem sozinho.
            </Tip>
          </>
        )}
        {isGm && (
          <Link to="/mestre/combate" className="vg-btn vg-btn-ghost vg-btn-sm">
            <span className="vg-btn-label">Rastreador</span>
          </Link>
        )}
      </div>
    </section>
  );
}
