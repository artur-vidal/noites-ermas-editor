import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useGameLists } from '../campaign/gameListsContext';
import { resetPatches, type ResetEvent } from '../sheet/classUses';
import { derive, type Derived } from '../sheet/derived';
import { BUFF_TARGETS, normalizeSheet, type Sheet } from '../sheet/schema';
import {
  applyBuff,
  applyStatus,
  giveExp,
  givePr,
  longRest,
  shortRest,
  type ActionResult,
} from './groupActions';
import { useParty } from './useParty';
import '../sheet/sheet.css';
import './party.css';
import { useConfirm } from '../../ui';

type Action = (sheet: Sheet, d: Derived) => ActionResult;

const toNum = (v: string) => {
  const n = Number(v.replace(',', '.'));
  return v.trim() === '' || !Number.isFinite(n) ? null : n;
};

/** GM: actions applied to several characters at once (through patch_character, so they're logged). */
export function ActionsPage() {
  const confirm = useConfirm();
  const { rows } = useParty();
  const { statuses } = useGameLists();
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [exp, setExp] = useState('');
  const [pr, setPr] = useState('');
  const [buffAlvo, setBuffAlvo] = useState<string>(BUFF_TARGETS[0]?.key ?? 'FOR');
  const [buffValor, setBuffValor] = useState('1');
  const [buffNome, setBuffNome] = useState('');
  const [buffRod, setBuffRod] = useState('');
  const [statusKey, setStatusKey] = useState(statuses[0]?.key ?? '');
  const [statusRod, setStatusRod] = useState('');

  const selected = (rows ?? []).filter((r) => !excluded.has(r.id));
  // Buttons stay disabled until the characters are loaded and at least one is selected.
  const ready = rows !== null && selected.length > 0;

  async function run(titulo: string, action: Action) {
    if (!supabase || selected.length === 0) return;
    setBusy(true);
    setError(null);
    const lines: string[] = [];
    try {
      for (const row of selected) {
        const sheet = normalizeSheet(row.data);
        const result = action(sheet, derive(sheet, statuses));
        const name = sheet.ficha.identidade.personagem || row.name;
        if (result.patches.length === 0) {
          lines.push(`${name}: nada a ajustar`);
          continue;
        }
        const { error: err } = await supabase.rpc('patch_character', {
          p_id: row.id,
          p_patches: result.patches,
        });
        lines.push(err ? `${name}: erro — ${err.message}` : `${name}: ${result.summary}`);
      }
      setLog([`${titulo} — ${new Date().toLocaleTimeString('pt-BR')}`, ...lines]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const reset = async (event: ResetEvent, titulo: string) => {
    const ok = await confirm({
      title: `${titulo}: aplicar aos personagens selecionados?`,
      confirmLabel: 'Aplicar',
    });
    if (!ok) return;
    void run(titulo, (sheet, d) => {
      const patches = resetPatches(sheet, event, d);
      return { patches, summary: `${patches.length} ajuste(s)` };
    });
  };

  const statusDef = statuses.find((s) => s.key === statusKey);

  return (
    <>
      <header>
        <h1 className="page-title">Ações</h1>
        <p className="hint">
          Valem para os personagens marcados. Tudo fica no histórico das fichas.
        </p>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <section className="card">
        <h2 className="card-title">Personagens</h2>
        {!rows ? (
          <p className="hint">Carregando…</p>
        ) : (
          <div className="chips" role="group" aria-label="Personagens selecionados">
            {rows.map((r) => {
              const on = !excluded.has(r.id);
              const name = normalizeSheet(r.data).ficha.identidade.personagem || r.name;
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`chip ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  onClick={() => {
                    const next = new Set(excluded);
                    if (on) next.add(r.id);
                    else next.delete(r.id);
                    setExcluded(next);
                  }}
                >
                  {name}
                </button>
              );
            })}
          </div>
        )}
        <p className="hint">{selected.length} selecionado(s).</p>
      </section>

      <div className="actions-grid">
        <section className="card">
          <h2 className="card-title">EXP e PR</h2>
          <div className="buff-add-row">
            <div style={{ flex: '1 1 100px' }}>
              <label className="label" htmlFor="act-exp">
                EXP
              </label>
              <input
                id="act-exp"
                className="input num"
                value={exp}
                onChange={(e) => setExp(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn"
              disabled={!ready || busy || toNum(exp) === null}
              onClick={() => void run('EXP', (s) => giveExp(s, toNum(exp)!))}
            >
              Dar EXP
            </button>
          </div>
          <div className="buff-add-row">
            <div style={{ flex: '1 1 100px' }}>
              <label className="label" htmlFor="act-pr">
                PR
              </label>
              <input
                id="act-pr"
                className="input num"
                value={pr}
                onChange={(e) => setPr(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn"
              disabled={!ready || busy || toNum(pr) === null}
              onClick={() => void run('PR', (s) => givePr(s, toNum(pr)!))}
            >
              Dar PR
            </button>
          </div>
        </section>

        <section className="card">
          <div>
            <h2 className="card-title">Descanso</h2>
            <p className="hint">
              Curto: +VITd6 PV e +1d6 Energia (rolados para cada um). Longo: PV cheio, +Energia máx.
              e todos os usos de magia.
            </p>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn"
              disabled={!ready || busy}
              onClick={() => void run('Descanso curto', (s, d) => shortRest(s, d))}
            >
              Descanso curto
            </button>
            <button
              type="button"
              className="btn"
              disabled={!ready || busy}
              onClick={() => void run('Descanso longo', longRest)}
            >
              Descanso longo
            </button>
          </div>
        </section>

        <section className="card">
          <h2 className="card-title">Aplicar buff</h2>
          <div className="buff-add-row">
            <div style={{ flex: '2 1 150px' }}>
              <label className="label" htmlFor="act-buff-alvo">
                Atributo
              </label>
              <select
                id="act-buff-alvo"
                className="input"
                value={buffAlvo}
                onChange={(e) => setBuffAlvo(e.target.value)}
              >
                {BUFF_TARGETS.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ flex: '0 1 80px' }}>
              <label className="label" htmlFor="act-buff-valor">
                Valor
              </label>
              <input
                id="act-buff-valor"
                className="input num"
                value={buffValor}
                onChange={(e) => setBuffValor(e.target.value)}
              />
            </div>
          </div>
          <div className="buff-add-row">
            <div style={{ flex: '2 1 150px' }}>
              <label className="label" htmlFor="act-buff-nome">
                Origem
              </label>
              <input
                id="act-buff-nome"
                className="input"
                value={buffNome}
                onChange={(e) => setBuffNome(e.target.value)}
              />
            </div>
            <div style={{ flex: '0 1 80px' }}>
              <label className="label" htmlFor="act-buff-rod">
                Rodadas
              </label>
              <input
                id="act-buff-rod"
                className="input num"
                placeholder="∞"
                value={buffRod}
                onChange={(e) => setBuffRod(e.target.value)}
              />
            </div>
          </div>
          <button
            type="button"
            className="btn"
            disabled={!ready || busy || !toNum(buffValor)}
            onClick={() =>
              void run('Buff', (s) =>
                applyBuff(s, buffAlvo, toNum(buffValor)!, buffNome.trim(), toNum(buffRod)),
              )
            }
          >
            Aplicar buff
          </button>
        </section>

        <section className="card">
          <h2 className="card-title">Aplicar condição</h2>
          <div className="buff-add-row">
            <div style={{ flex: '2 1 150px' }}>
              <label className="label" htmlFor="act-status">
                Status
              </label>
              <select
                id="act-status"
                className="input"
                value={statusKey}
                onChange={(e) => setStatusKey(e.target.value)}
              >
                {statuses.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.nome}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ flex: '0 1 80px' }}>
              <label className="label" htmlFor="act-status-rod">
                Rodadas
              </label>
              <input
                id="act-status-rod"
                className="input num"
                placeholder="∞"
                value={statusRod}
                onChange={(e) => setStatusRod(e.target.value)}
              />
            </div>
          </div>
          <button
            type="button"
            className="btn"
            disabled={!ready || busy || !statusDef}
            onClick={() =>
              void run(`Condição ${statusDef!.nome}`, (s) =>
                applyStatus(s, statusDef!, toNum(statusRod)),
              )
            }
          >
            Aplicar condição
          </button>
        </section>

        <section className="card">
          <div>
            <h2 className="card-title">Fim de combate</h2>
            <p className="hint">
              Recupera os poderes “por combate” (Overclock, Cognição Receptiva, Aegis…).
            </p>
          </div>
          <button
            type="button"
            className="btn"
            disabled={!ready || busy}
            onClick={() => reset('combate', 'Fim de combate')}
          >
            Fim de combate
          </button>
        </section>

        <section className="card">
          <div>
            <h2 className="card-title">Novo dia</h2>
            <p className="hint">
              Recupera poderes “por dia” e “por combate”, zera reservas diárias (PMA, Pontos de
              Recuperação) e recarrega as Cargas de Sorte (= SOR).
            </p>
          </div>
          <button
            type="button"
            className="btn"
            disabled={!ready || busy}
            onClick={() => reset('dia', 'Novo dia')}
          >
            Novo dia
          </button>
        </section>
      </div>

      {log.length > 0 && (
        <section className="card" aria-label="Resultado">
          <ul className="plain-list">
            {log.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
