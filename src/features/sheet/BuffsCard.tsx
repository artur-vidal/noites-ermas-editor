import { useRef, useState, type FormEvent } from 'react';
import { Button, Icon, Note, Tip } from '../../ui';
import { useFlipChildren } from '../../ui/motion';
import { useSheetActions, useSheet } from './context';
import { NumberField, TextField } from './fields';
import { BUFF_TARGETS, buffTargetLabel, newBuff } from './schema';
import { Toggle } from '../../ui/LocalFirstInputs';

const GROUPS = [...new Set(BUFF_TARGETS.map((t) => t.group))];

function signed(n: number | null): string {
  if (n === null) return '—';
  return n > 0 ? `+${n}` : String(n);
}

/** Active buffs: quick add, toggle, rounds left, remove. Feeds the attribute "bônus" boxes. */
export function BuffsCard() {
  const sheet = useSheet();
  const { set } = useSheetActions();
  const buffs = sheet.ficha.buffs;

  const [alvo, setAlvo] = useState<string>(BUFF_TARGETS[0]?.key ?? 'FOR');
  const [valor, setValor] = useState('1');
  const [nome, setNome] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  useFlipChildren(listRef);

  function add(e: FormEvent) {
    e.preventDefault();
    const v = Number(valor.replace(',', '.'));
    if (!Number.isFinite(v) || v === 0) return;
    set(['ficha', 'buffs'], [...buffs, newBuff(alvo, v, nome.trim())]);
    setNome('');
  }

  function remove(i: number) {
    set(
      ['ficha', 'buffs'],
      buffs.filter((_, j) => j !== i),
    );
  }

  function tick(i: number) {
    const b = buffs[i];
    if (!b || b.duracao === null) return;
    if (b.duracao <= 1) remove(i);
    else set(['ficha', 'buffs', String(i), 'duracao'], b.duracao - 1);
  }

  return (
    <section className="fx-list" aria-labelledby="buffs-title">
      <div className="fx-list-head">
        <h2 id="buffs-title" className="heading sheet-h">
          Buffs
        </h2>
        <Tip label="Ajuda: buffs">
          Buffs de combate somam no atributo; buffs sociais somam no Grau.
        </Tip>
      </div>

      <form className="fx-add" onSubmit={add} aria-label="Adicionar buff">
        <div className="vg-field">
          <label className="vg-field-label" htmlFor="buff-alvo">
            Atributo
          </label>
          <div className="vg-select">
            <select
              id="buff-alvo"
              className="vg-input"
              value={alvo}
              onChange={(e) => setAlvo(e.target.value)}
            >
              {GROUPS.map((g) => (
                <optgroup key={g} label={g}>
                  {BUFF_TARGETS.filter((t) => t.group === g).map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <Icon name="chevron-right" size={16} className="vg-select-caret" />
          </div>
        </div>
        <div className="vg-field fx-add-num">
          <label className="vg-field-label" htmlFor="buff-valor">
            Valor
          </label>
          <input
            id="buff-valor"
            className="vg-input vg-input-num"
            inputMode="decimal"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </div>
        <div className="vg-field">
          <label className="vg-field-label" htmlFor="buff-nome">
            Origem (opcional)
          </label>
          <input
            id="buff-nome"
            className="vg-input"
            placeholder="ex.: Tarukaja"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </div>
        <Button type="submit" variant="secondary" size="sm" icon="plus">
          Adicionar
        </Button>
      </form>

      {buffs.length === 0 ? (
        <Note tone="pencil">Nenhum buff ativo.</Note>
      ) : (
        <ul ref={listRef} className="fx-rows" aria-label="Buffs">
          {buffs.map((b, i) => {
            const base = ['ficha', 'buffs', String(i)];
            const label = `${buffTargetLabel(b.alvo)} ${signed(b.valor)}`;
            const neg = (b.valor ?? 0) < 0;
            return (
              <li key={b.id || i} className={`fx-row ${b.ativo ? '' : 'is-off'}`}>
                <Toggle
                  checked={b.ativo}
                  aria-label={`Ativo: ${label}`}
                  title={b.ativo ? 'Desativar' : 'Ativar'}
                  onChecked={(v) => set([...base, 'ativo'], v)}
                />
                <div className="fx-row-main">
                  <h3 className="fx-row-title">
                    <span className={`buff-val ${neg ? 'is-blood' : 'is-glow'}`}>
                      {signed(b.valor)}
                    </span>
                    <span className="buff-target">{buffTargetLabel(b.alvo)}</span>
                  </h3>
                  <TextField
                    path={[...base, 'nome']}
                    srLabel={`Origem: ${label}`}
                    placeholder="Origem (ex.: Tarukaja)"
                    className="fx-row-origin"
                  />
                </div>
                <div className="fx-row-side">
                  <NumberField
                    path={[...base, 'valor']}
                    srLabel={`Valor: ${label}`}
                    inputClassName="input-sm"
                  />
                  <NumberField
                    path={[...base, 'duracao']}
                    srLabel={`Rodadas restantes: ${label}`}
                    placeholder="∞"
                    inputClassName="input-sm"
                  />
                  <span className="small fx-row-unit">rodadas</span>
                  {b.duracao !== null && (
                    <Button
                      variant="ghost"
                      size="sm"
                      title="Passar uma rodada"
                      aria-label={`Passar uma rodada: ${label}`}
                      onClick={() => tick(i)}
                    >
                      Passar rodada
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    aria-label={`Remover buff: ${label}`}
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
