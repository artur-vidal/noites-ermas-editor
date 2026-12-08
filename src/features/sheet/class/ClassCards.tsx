import { RESET_LABEL, usesMax, type ClassDef } from '../../../rules/classes';
import { useDerived, useSheetActions, useSheetSnapshot } from '../context';
import { spendUsePatch, usesLeft } from '../classUses';
import { CheckboxField, NumberField, TextField } from '../fields';
import { emptyClassEntry, type ClassEntry } from '../schema';

/** Limited-use powers (dots + Usar/Devolver) and point pools (+/−). */
export function ClassUsesCard({ def }: { def: ClassDef }) {
  const { sheet } = useSheetSnapshot();
  const { set } = useSheetActions();
  const d = useDerived();
  if (def.uses.length === 0 && def.pools.length === 0) return null;

  return (
    <section className="card">
      <div>
        <h2 className="card-title">Usos e reservas</h2>
        <p className="hint">
          “Por dia” e “por combate” voltam quando o mestre usa Novo dia / Fim de combate.
        </p>
      </div>
      <ul className="uses-list">
        {def.uses.map((u) => {
          const max = usesMax(u, d.level);
          const left = usesLeft(sheet, u, d.level);
          const apply = (delta: 1 | -1) => {
            const p = spendUsePatch(sheet, u, d.level, delta);
            set(p.path, p.value);
          };
          return (
            <li key={u.id} className="use">
              <div className="use-head">
                <strong>{u.nome}</strong>
                <span className="use-meta">
                  {max}× {RESET_LABEL[u.reset]}
                </span>
                <span className="use-dots" aria-label={`${u.nome}: ${left} de ${max} restantes`}>
                  {Array.from({ length: max }, (_, i) => (
                    <span key={i} className={`dot ${i < left ? 'on' : ''}`} />
                  ))}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={left === 0}
                  onClick={() => apply(1)}
                >
                  Usar
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={left === max}
                  aria-label={`Devolver um uso de ${u.nome}`}
                  onClick={() => apply(-1)}
                >
                  ↺
                </button>
              </div>
              <p className="hint">{u.resumo}</p>
            </li>
          );
        })}
        {def.pools.map((p) => {
          const path = ['ficha', 'classe', 'reservas', p.id];
          const value = sheet.ficha.classe.reservas[p.id] ?? 0;
          const max = p.max ? p.max(d.level) : null;
          return (
            <li key={p.id} className="use">
              <div className="use-head">
                <strong>{p.nome}</strong>
                {p.reset !== 'nunca' && (
                  <span className="use-meta">zera {RESET_LABEL[p.reset]}</span>
                )}
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label={`Gastar 1 de ${p.nome}`}
                  onClick={() => set(path, Math.max(0, value - 1))}
                >
                  −1
                </button>
                <NumberField
                  path={path}
                  srLabel={p.nome}
                  inputClassName="input-sm"
                  className="use-num"
                />
                {max !== null && <span className="use-meta">/ {max}</span>}
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label={`Ganhar 1 de ${p.nome}`}
                  onClick={() => set(path, max === null ? value + 1 : Math.min(max, value + 1))}
                >
                  +1
                </button>
              </div>
              <p className="hint">{p.resumo}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Reminders for powers without numbers to track. */
export function ClassInfoCard({ def }: { def: ClassDef }) {
  if (def.info.length === 0) return null;
  return (
    <section className="card">
      <h2 className="card-title">Poderes da classe</h2>
      <dl className="powers">
        {def.info.map((p) => (
          <div key={p.nome}>
            <dt>{p.nome}</dt>
            <dd>{p.resumo}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Editable list of named entries (spell cards, shards, pages, essences). */
export function ClassEntryList({
  path,
  items,
  nomeLabel,
  valorLabel,
  usadaLabel,
  addLabel,
  onAdd,
}: {
  path: string[];
  items: ClassEntry[];
  nomeLabel: string;
  valorLabel?: string;
  usadaLabel?: string;
  addLabel: string;
  /** Custom add (e.g. paying a cost first). Defaults to adding an empty entry. */
  onAdd?: () => void;
}) {
  const { set } = useSheetActions();
  return (
    <div className="stack">
      {items.length === 0 && <p className="hint">Nada ainda.</p>}
      {items.map((it, i) => {
        const p = [...path, String(i)];
        const label = it.nome || `${nomeLabel} ${i + 1}`;
        return (
          <div key={it.id || i} className={`entry ${it.usada ? 'is-off' : ''}`}>
            <TextField
              path={[...p, 'nome']}
              srLabel={`${nomeLabel} ${i + 1}`}
              placeholder={nomeLabel}
            />
            {valorLabel && (
              <NumberField
                path={[...p, 'valor']}
                srLabel={`${valorLabel}: ${label}`}
                placeholder={valorLabel}
                inputClassName="input-sm"
              />
            )}
            <TextField path={[...p, 'nota']} srLabel={`Nota: ${label}`} placeholder="Nota" />
            {usadaLabel && <CheckboxField path={[...p, 'usada']} label={usadaLabel} />}
            <button
              type="button"
              className="btn-ghost danger"
              aria-label={`Remover ${label}`}
              onClick={() =>
                set(
                  path,
                  items.filter((_, j) => j !== i),
                )
              }
            >
              ✕
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="btn-ghost add-btn"
        onClick={() => (onAdd ? onAdd() : set(path, [...items, emptyClassEntry()]))}
      >
        + {addLabel}
      </button>
    </div>
  );
}
