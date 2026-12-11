import { useRef, useState, type FormEvent } from 'react';
import { Button, Icon, Note, Tip } from '../../ui';
import { useFlipChildren } from '../../ui/motion';
import type { StatusDef } from '../../rules/statuses';
import { useSheetActions, useSheet } from './context';
import { NumberField } from './fields';
import { newStatus } from './schema';
import { Toggle } from '../../ui/LocalFirstInputs';

const CATEGORIES = ['Mental', 'Nervoso', 'Misto', 'Outro'] as const;

/** Active status afflictions: numeric effects are applied to the sheet automatically. */
export function StatusCard({ defs, danoPorTurno }: { defs: StatusDef[]; danoPorTurno: number }) {
  const sheet = useSheet();
  const { set } = useSheetActions();
  const list = sheet.ficha.status;
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const [key, setKey] = useState(defs[0]?.key ?? '');
  const listRef = useRef<HTMLUListElement>(null);
  useFlipChildren(listRef);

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
    <section className="fx-list" aria-labelledby="status-title">
      <div className="fx-list-head">
        <h2 id="status-title" className="heading sheet-h">
          Condições
        </h2>
        <Tip label="Ajuda: condições">
          Efeitos numéricos (dados, atributos, movimento) já entram nos totais. Passar rodada
          desconta 1 da duração.
        </Tip>
      </div>

      <form className="fx-add" onSubmit={add} aria-label="Adicionar condição">
        <div className="vg-field">
          <label className="vg-field-label" htmlFor="status-key">
            Status
          </label>
          <div className="vg-select">
            <select
              id="status-key"
              className="vg-input"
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
            <Icon name="chevron-right" size={16} className="vg-select-caret" />
          </div>
        </div>
        <Button type="submit" variant="secondary" size="sm" icon="plus">
          Aplicar
        </Button>
        {byKey.get(key) && <p className="small fx-add-hint">{byKey.get(key)!.resumo}</p>}
      </form>

      {list.length === 0 ? (
        <Note tone="pencil">Nenhuma condição.</Note>
      ) : (
        <ul ref={listRef} className="fx-rows" aria-label="Condições ativas">
          {list.map((st, i) => {
            const def = byKey.get(st.key);
            const name = def?.nome ?? st.nome ?? st.key;
            return (
              <li key={st.id || i} className={`fx-row ${st.ativo ? '' : 'is-off'}`}>
                <Toggle
                  checked={st.ativo}
                  aria-label={`Ativa: ${name}`}
                  onChecked={(v) => set(['ficha', 'status', String(i), 'ativo'], v)}
                />
                <div className="fx-row-main">
                  <h3 className="fx-row-title">
                    <span className="is-blood">{name}</span>
                    {def && (
                      <span className="fx-row-meta">
                        {def.categoria}
                        {def.recuperacao === null
                          ? ' · recupera no fim do turno'
                          : ` · recuperação ${def.recuperacao}%`}
                      </span>
                    )}
                  </h3>
                  <p className="fx-row-text">
                    {def ? def.resumo : 'Status não está mais na lista; sem efeitos automáticos.'}
                    {def?.efeitos.danoPorTurnoPct && st.ativo
                      ? ` Agora: ${danoPorTurno} de dano por turno.`
                      : ''}
                  </p>
                </div>
                <div className="fx-row-side">
                  <NumberField
                    path={['ficha', 'status', String(i), 'rodadas']}
                    srLabel={`Rodadas restantes: ${name}`}
                    placeholder="∞"
                    inputClassName="input-sm"
                  />
                  <span className="small fx-row-unit">rodadas</span>
                  {st.rodadas !== null && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Passar uma rodada: ${name}`}
                      onClick={() => tick(i)}
                    >
                      Passar rodada
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    aria-label={`Remover condição: ${name}`}
                    onClick={() => remove(i)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
