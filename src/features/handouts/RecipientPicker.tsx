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
      <legend className="vg-field-label">Para quem</legend>
      <label className="handout-radio">
        <input type="radio" checked={value === null} onChange={() => onChange(null)} />
        Todos os jogadores
      </label>
      <label className="handout-radio">
        <input
          type="radio"
          checked={value !== null}
          onChange={() => value === null && onChange([])}
        />
        Escolher jogadores
      </label>
      {value !== null && (
        <div className="handout-recipient-list">
          {players.length === 0 && <span className="small">Nenhum jogador cadastrado.</span>}
          {players.map((p) => (
            <label key={p.id} className="handout-check">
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
