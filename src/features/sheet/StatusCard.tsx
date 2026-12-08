import { useState, type FormEvent } from 'react';
import type { StatusDef } from '../../rules/statuses';
import { useSheetActions, useSheetSnapshot } from './context';
import { NumberField, TextArea } from './fields';
import { newStatus } from './schema';

const CATEGORIES = ['Mental', 'Nervoso', 'Misto', 'Outro'] as const;

/** Active status afflictions: numeric effects are applied to the sheet automatically. */
export function StatusCard({ defs, danoPorTurno }: { defs: StatusDef[]; danoPorTurno: number }) {
  const { sheet } = useSheetSnapshot();
  const { set } = useSheetActions();
  const list = sheet.ficha.status;
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const [key, setKey] = useState(defs[0]?.key ?? '');

  function add(e: FormEvent) {
    e.preventDefault();
    const def = byKey.get(key);
    if (!def) return;
    set(['ficha', 'status'], [...list, newStatus(def.key, def.nome)]);
  }

  function remove(i: number) {
    set(
      ['ficha', 'status'],
      list.filter((_, j) => j !== i),
    );
  }

  function tick(i: number) {
    const st = list[i];
    if (!st || st.rodadas === null) return;
    if (st.rodadas <= 1) remove(i);
    else set(['ficha', 'status', String(i), 'rodadas'], st.rodadas - 1);
  }

  return (
    <section className="card" aria-labelledby="status-title">
      <div>
        <h2 id="status-title" className="card-title">
          Condições
        </h2>
        <p className="hint">Efeitos numéricos (dados, atributos, movimento) entram nos totais.</p>
      </div>

      <form className="buff-add" onSubmit={add} aria-label="Adicionar condição">
        <div className="buff-add-row">
          <div style={{ flex: '1 1 180px' }}>
            <label className="label" htmlFor="status-key">
              Status
            </label>
            <select
              id="status-key"
              className="input"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            >
              {CATEGORIES.map((c) => {
                const items = defs.filter((d) => d.categoria === c);
                if (items.length === 0) return null;
                return (
                  <optgroup key={c} label={c}>
                    {items.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.nome}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>
          <button type="submit" className="btn">
            Aplicar
          </button>
        </div>
        {byKey.get(key) && <p className="hint">{byKey.get(key)!.resumo}</p>}
      </form>

      {list.length === 0 ? (
        <p className="hint">Nenhuma condição.</p>
      ) : (
        <ul className="buff-list" aria-label="Condições ativas">
          {list.map((st, i) => {
            const def = byKey.get(st.key);
            const name = def?.nome ?? st.nome ?? st.key;
            return (
              <li key={st.id || i} className={`buff status ${st.ativo ? '' : 'is-off'}`}>
                <label className="buff-toggle">
                  <input
                    type="checkbox"
                    checked={st.ativo}
                    aria-label={`Ativa: ${name}`}
                    onChange={(e) => set(['ficha', 'status', String(i), 'ativo'], e.target.checked)}
                  />
                </label>
                <div className="buff-main">
                  <div className="buff-head">
                    <span className="status-name">{name}</span>
                    {def && (
                      <span className="status-meta">
                        {def.categoria}
                        {def.recuperacao === null
                          ? ' · recupera no fim do turno'
                          : ` · recuperação ${def.recuperacao}%`}
                      </span>
                    )}
                  </div>
                  <p className="status-summary">
                    {def ? def.resumo : 'Status não está mais na lista; sem efeitos automáticos.'}
                    {def?.efeitos.danoPorTurnoPct && st.ativo
                      ? ` Agora: ${danoPorTurno} de dano por turno.`
                      : ''}
                  </p>
                  <div className="buff-fields">
                    <div className="buff-mini">
                      <span aria-hidden>Rodadas</span>
                      <NumberField
                        path={['ficha', 'status', String(i), 'rodadas']}
                        srLabel={`Rodadas restantes: ${name}`}
                        placeholder="∞"
                        inputClassName="input-sm"
                      />
                    </div>
                  </div>
                </div>
                <div className="buff-actions">
                  {st.rodadas !== null && (
                    <button
                      type="button"
                      className="btn-ghost"
                      aria-label={`Passar uma rodada: ${name}`}
                      onClick={() => tick(i)}
                    >
                      −1 rod.
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-ghost danger"
                    aria-label={`Remover condição: ${name}`}
                    onClick={() => remove(i)}
                  >
                    ✕
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <TextArea path={['ficha', 'condicoes']} label="Notas de combate" rows={3} />
    </section>
  );
}
