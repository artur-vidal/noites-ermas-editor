import { sidesOf } from '../../rules/dice';
import { Icon } from '../../ui';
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

  const pools: { key: 'acerto' | 'esquiva'; label: string }[] = [
    { key: 'acerto', label: 'Acerto' },
    { key: 'esquiva', label: 'Esquiva' },
  ];
  return (
    <div className="roll-row" role="group" aria-label="Rolagens">
      {pools.map(({ key, label }) => {
        const p = d[key];
        return (
          <button
            key={key}
            type="button"
            className="roll-btn"
            disabled={!canRoll || p.blocked}
            aria-label={`Rolar ${label.toLowerCase()}: ${formatPool(p)}`}
            onClick={() => rollPool(key)}
          >
            <Icon name="dice" size={16} className="roll-btn-icon" />
            <span>{label}</span> <b>{formatPool(p)}</b>
          </button>
        );
      })}
      <button
        type="button"
        className="roll-btn"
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
        <Icon name="dice" size={16} className="roll-btn-icon" />
        <span>Iniciativa</span> <b>{withModifier('1d12', d.iniciativa)}</b>
      </button>
    </div>
  );
}
