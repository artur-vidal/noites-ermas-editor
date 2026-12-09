import type { Player } from './handouts';

/** Everyone (null) or chosen players. */
export function RecipientPicker({
  players,
  value,
  onChange,
}: {
  players: Player[];
  value: string[] | null;
  onChange: (v: string[] | null) => void;
}) {
  const chosen = value ?? [];
  return (
    <fieldset className="handout-recipients">
      <legend className="label">Para quem</legend>
      <div className="dice-segment" role="radiogroup" aria-label="Para quem">
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          onClick={() => onChange(null)}
        >
          Todos
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={value !== null}
          onClick={() => value === null && onChange([])}
        >
          Escolher jogadores
        </button>
      </div>
      {value !== null && (
        <div className="handout-recipient-list">
          {players.length === 0 && <span className="hint">Nenhum jogador cadastrado.</span>}
          {players.map((p) => (
            <label key={p.id} className="dice-check">
              <input
                type="checkbox"
                checked={chosen.includes(p.id)}
                onChange={(e) =>
                  onChange(
                    e.target.checked ? [...chosen, p.id] : chosen.filter((id) => id !== p.id),
                  )
                }
              />
              {p.nome}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
