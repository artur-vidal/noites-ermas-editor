import { sidesOf } from '../../rules/dice';
import { useDice } from '../dice/diceContext';
import { formatPool, withModifier, type Derived } from './derived';

/** Hit, dodge and initiative; click one to roll it (the dice panel shows the result). */
export function DerivedRow({ d }: { d: Derived }) {
  const { roll, setOpen, character, stage } = useDice();
  const canRoll = character !== null && stage.pending === null;

  function rollPool(kind: 'acerto' | 'esquiva') {
    const p = kind === 'acerto' ? d.acerto : d.esquiva;
    setOpen(true);
    void roll({
      kind,
      label: kind === 'acerto' ? 'Acerto' : 'Esquiva',
      terms: [{ n: p.count, sides: sidesOf(p.die), sign: 1, tag: kind }],
    });
  }

  return (
    <div className="derived-row">
      <span>
        Acerto{' '}
        <button
          type="button"
          className="derived-roll"
          disabled={!canRoll || d.acerto.blocked}
          aria-label={`Rolar acerto: ${formatPool(d.acerto)}`}
          onClick={() => rollPool('acerto')}
        >
          <strong>{formatPool(d.acerto)}</strong>
        </button>
      </span>
      <span>
        Esquiva{' '}
        <button
          type="button"
          className="derived-roll"
          disabled={!canRoll || d.esquiva.blocked}
          aria-label={`Rolar esquiva: ${formatPool(d.esquiva)}`}
          onClick={() => rollPool('esquiva')}
        >
          <strong>{formatPool(d.esquiva)}</strong>
        </button>
      </span>
      <span>
        Iniciativa{' '}
        <button
          type="button"
          className="derived-roll"
          disabled={!canRoll}
          aria-label={`Rolar iniciativa: ${withModifier('1d12', d.iniciativa)}`}
          onClick={() => {
            setOpen(true);
            void roll({
              kind: 'iniciativa',
              label: 'Iniciativa',
              terms: [{ n: 1, sides: 12, sign: 1 }],
              modifier: d.iniciativa,
            });
          }}
        >
          <strong>{withModifier('1d12', d.iniciativa)}</strong>
        </button>
      </span>
      <span>
        Movimento <strong>{d.movimento}</strong>
      </span>
    </div>
  );
}
