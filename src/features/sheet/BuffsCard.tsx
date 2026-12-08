import { useState, type FormEvent } from 'react';
import { useSheetActions, useSheetSnapshot } from './context';
import { NumberField, TextArea, TextField } from './fields';
import { BUFF_TARGETS, buffTargetLabel, newBuff } from './schema';

const GROUPS = [...new Set(BUFF_TARGETS.map((t) => t.group))];

function signed(n: number | null): string {
  if (n === null) return '—';
  return n > 0 ? `+${n}` : String(n);
}

/** Active buffs: quick add, toggle, rounds left, remove. Feeds the attribute "bônus" boxes. */
export function BuffsCard() {
  const { sheet } = useSheetSnapshot();
  const { set } = useSheetActions();
  const buffs = sheet.ficha.buffs;

  const [alvo, setAlvo] = useState<string>(BUFF_TARGETS[0]?.key ?? 'FOR');
  const [valor, setValor] = useState('1');
  const [nome, setNome] = useState('');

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
    <section className="card" aria-labelledby="buffs-title">
      <div>
        <h2 id="buffs-title" className="card-title">
          Buffs e condições
        </h2>
        <p className="hint">Buffs de combate somam no atributo; buffs sociais somam no Grau.</p>
      </div>

      <form className="buff-add" onSubmit={add} aria-label="Adicionar buff">
        <div className="buff-add-row">
          <div style={{ flex: '2 1 150px' }}>
            <label className="label" htmlFor="buff-alvo">
              Atributo
            </label>
            <select
              id="buff-alvo"
              className="input"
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
          </div>
          <div style={{ flex: '0 1 80px' }}>
            <label className="label" htmlFor="buff-valor">
              Valor
            </label>
            <input
              id="buff-valor"
              className="input num"
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
          </div>
        </div>
        <div className="buff-add-row">
          <div style={{ flex: '1 1 160px' }}>
            <label className="label" htmlFor="buff-nome">
              Origem (opcional)
            </label>
            <input
              id="buff-nome"
              className="input"
              placeholder="ex.: Tarukaja"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          </div>
          <button type="submit" className="btn">
            Adicionar
          </button>
        </div>
      </form>

      {buffs.length === 0 ? (
        <p className="hint">Nenhum buff ativo.</p>
      ) : (
        <ul className="buff-list" aria-label="Buffs">
          {buffs.map((b, i) => {
            const base = ['ficha', 'buffs', String(i)];
            const label = `${buffTargetLabel(b.alvo)} ${signed(b.valor)}`;
            return (
              <li key={b.id || i} className={`buff ${b.ativo ? '' : 'is-off'}`}>
                <label className="buff-toggle" title={b.ativo ? 'Desativar' : 'Ativar'}>
                  <input
                    type="checkbox"
                    checked={b.ativo}
                    aria-label={`Ativo: ${label}`}
                    onChange={(e) => set([...base, 'ativo'], e.target.checked)}
                  />
                </label>
                <div className="buff-main">
                  <div className="buff-head">
                    <span className={`buff-value ${(b.valor ?? 0) < 0 ? 'neg' : ''}`}>
                      {signed(b.valor)}
                    </span>
                    <span className="buff-target">{buffTargetLabel(b.alvo)}</span>
                  </div>
                  <TextField
                    path={[...base, 'nome']}
                    srLabel={`Origem: ${label}`}
                    placeholder="Origem (ex.: Tarukaja)"
                  />
                  <div className="buff-fields">
                    <div className="buff-mini">
                      <span aria-hidden>Valor</span>
                      <NumberField
                        path={[...base, 'valor']}
                        srLabel={`Valor: ${label}`}
                        inputClassName="input-sm"
                      />
                    </div>
                    <div className="buff-mini">
                      <span aria-hidden>Rodadas</span>
                      <NumberField
                        path={[...base, 'duracao']}
                        srLabel={`Rodadas restantes: ${label}`}
                        placeholder="∞"
                        inputClassName="input-sm"
                      />
                    </div>
                  </div>
                </div>
                <div className="buff-actions">
                  {b.duracao !== null && (
                    <button
                      type="button"
                      className="btn-ghost"
                      title="Passar uma rodada"
                      aria-label={`Passar uma rodada: ${label}`}
                      onClick={() => tick(i)}
                    >
                      −1 rod.
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-ghost danger"
                    aria-label={`Remover buff: ${label}`}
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

      <TextArea path={['ficha', 'condicoes']} label="Condições e notas" rows={3} />
    </section>
  );
}
