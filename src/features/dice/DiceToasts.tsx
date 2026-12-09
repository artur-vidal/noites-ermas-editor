import { rollTitle, type RollRow } from '../../rules/dice';

/** Someone else rolled while the panel was closed. */
export function DiceToasts({ toasts, onOpen }: { toasts: RollRow[]; onOpen: () => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="dice-toasts" aria-live="polite">
      {toasts.map((r) => (
        <button key={r.id} type="button" className="dice-toast" onClick={onOpen}>
          <span className="dice-toast-who">{r.character_name || r.who}</span>
          <span className="dice-toast-what">{rollTitle(r)}</span>
          <strong className="dice-toast-total">{r.total}</strong>
        </button>
      ))}
    </div>
  );
}
