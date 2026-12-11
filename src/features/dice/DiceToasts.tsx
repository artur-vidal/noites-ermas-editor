import { rollTitle, type RollRow } from '../../rules/dice';
import { Note } from '../../ui';
import { rollToastTone } from './rollTone';
import { useAnimatedNumber } from '../../ui/motion';
import { RollDice } from './RollCard';

/** Someone else rolled while the dice drawer was closed: who, what, the dice and the total. */
export function RollToast({ row, onOpen }: { row: RollRow; onOpen: () => void }) {
  const tone = rollToastTone(row);
  const total = useAnimatedNumber(row.total, 400);
  return (
    <button type="button" className="roll-toast" onClick={onOpen} title="Abrir os dados">
      <span className="roll-toast-what">
        <span className="small">
          <b>{row.character_name || row.who}</b> · {rollTitle(row)}
        </span>
        <RollDice row={row} />
      </span>
      <span className="roll-toast-total">
        <span className={`stat is-${tone}`}>{total}</span>
        {tone === 'glow' && <Note tone="glow">crítico!</Note>}
        {tone === 'blood' && <Note tone="blood">perdeu um marcador</Note>}
      </span>
    </button>
  );
}
