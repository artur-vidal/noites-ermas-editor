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
import {
  Button,
  Card,
  Field,
  Icon,
  Input,
  Loading,
  NumberInput,
  Select,
  SkeletonRows,
  Tip,
  useConfirm,
} from '../../ui';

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

  const names = (rows ?? []).map((r) => ({
    id: r.id,
    name: normalizeSheet(r.data).ficha.identidade.personagem || r.name,
  }));
  const disabled = !ready || busy;

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Vale para os personagens marcados</p>
          <h1 className="page-title acts-title">
            Ações
            <Tip label="Ajuda: onde fica registrado">Tudo fica no histórico das fichas.</Tip>
          </h1>
        </div>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="acts-layout">
        <aside className="acts-side">
          <Card title="Personagens">
            {!rows ? (
              <Loading>
                <SkeletonRows rows={3} lead={20} lines={1} />
              </Loading>
            ) : (
              <div className="acts-chars" role="group" aria-label="Personagens selecionados">
                {names.map(({ id, name }) => {
                  const on = !excluded.has(id);
                  return (
                    <label key={id} className={`acts-char ${on ? 'is-on' : ''}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => {
                          const next = new Set(excluded);
                          if (on) next.add(id);
                          else next.delete(id);
                          setExcluded(next);
                        }}
                      />
                      {name}
                    </label>
                  );
                })}
              </div>
            )}
            <div className="acts-side-foot">
              <Button variant="ghost" size="sm" onClick={() => setExcluded(new Set())}>
                Marcar todos
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setExcluded(new Set(names.map((n) => n.id)))}
              >
                Limpar
              </Button>
              <span className="small sheet-muted">{selected.length} marcado(s)</span>
            </div>
          </Card>
        </aside>

        <section className="acts-grid" aria-label="Ações">
          <Card title="Novo dia">
            <div className="acts-row">
              <Button icon="sun" disabled={disabled} onClick={() => reset('dia', 'Novo dia')}>
                Novo dia
              </Button>
              <Tip label="Ajuda: o que um dia novo recupera">
                Recupera poderes “por dia” e “por combate”, zera reservas diárias (PMA, Pontos de
                Recuperação) e recarrega as Cargas de Sorte (= SOR).
              </Tip>
            </div>
          </Card>

          <Card title="Descanso">
            <div className="acts-row">
              <Button
                variant="secondary"
                disabled={disabled}
                onClick={() => void run('Descanso curto', (s, d) => shortRest(s, d))}
              >
                Descanso curto
              </Button>
              <Button
                variant="secondary"
                disabled={disabled}
                onClick={() => void run('Descanso longo', longRest)}
              >
                Descanso longo
              </Button>
              <Tip label="Ajuda: curto ou longo">
                Curto: +VITd6 PV e +1d6 Energia (rolados para cada um). Longo: PV cheio, +Energia
                máx. e todos os usos de magia.
              </Tip>
            </div>
          </Card>

          <Card title="Fim de combate">
            <div className="acts-row">
              <Button
                variant="secondary"
                disabled={disabled}
                onClick={() => reset('combate', 'Fim de combate')}
              >
                Fim de combate
              </Button>
              <Tip label="Ajuda: o que volta depois da luta">
                Recupera os poderes “por combate” (Overclock, Cognição Receptiva, Aegis…).
              </Tip>
            </div>
          </Card>

          <Card title="EXP e PR">
            <div className="acts-form">
              <Field label="EXP" htmlFor="act-exp">
                <NumberInput id="act-exp" value={exp} onChange={(e) => setExp(e.target.value)} />
              </Field>
              <Button
                variant="secondary"
                disabled={disabled || toNum(exp) === null}
                onClick={() => void run('EXP', (s) => giveExp(s, toNum(exp)!))}
              >
                Dar EXP
              </Button>
            </div>
            <div className="acts-form">
              <Field label="PR" htmlFor="act-pr" hint="Pontos de Recurso: o dinheiro da campanha.">
                <NumberInput id="act-pr" value={pr} onChange={(e) => setPr(e.target.value)} />
              </Field>
              <Button
                variant="secondary"
                disabled={disabled || toNum(pr) === null}
                onClick={() => void run('PR', (s) => givePr(s, toNum(pr)!))}
              >
                Dar PR
              </Button>
            </div>
          </Card>

          <Card title="Aplicar buff">
            <div className="acts-pair">
              <Field label="Atributo" htmlFor="act-buff-alvo">
                <Select
                  id="act-buff-alvo"
                  value={buffAlvo}
                  onChange={(e) => setBuffAlvo(e.target.value)}
                  options={BUFF_TARGETS.map((t) => ({ value: t.key, label: t.label }))}
                />
              </Field>
              <Field label="Valor" htmlFor="act-buff-valor">
                <NumberInput
                  id="act-buff-valor"
                  value={buffValor}
                  onChange={(e) => setBuffValor(e.target.value)}
                />
              </Field>
            </div>
            <div className="acts-pair">
              <Field label="Origem" htmlFor="act-buff-nome">
                <Input
                  id="act-buff-nome"
                  value={buffNome}
                  onChange={(e) => setBuffNome(e.target.value)}
                />
              </Field>
              <Field label="Rodadas" htmlFor="act-buff-rod">
                <NumberInput
                  id="act-buff-rod"
                  placeholder="∞"
                  value={buffRod}
                  onChange={(e) => setBuffRod(e.target.value)}
                />
              </Field>
            </div>
            <div>
              <Button
                variant="secondary"
                icon="plus"
                disabled={disabled || !toNum(buffValor)}
                onClick={() =>
                  void run('Buff', (s) =>
                    applyBuff(s, buffAlvo, toNum(buffValor)!, buffNome.trim(), toNum(buffRod)),
                  )
                }
              >
                Aplicar buff
              </Button>
            </div>
          </Card>

          <Card title="Aplicar condição">
            <div className="acts-pair">
              <Field label="Status" htmlFor="act-status">
                <Select
                  id="act-status"
                  value={statusKey}
                  onChange={(e) => setStatusKey(e.target.value)}
                  options={statuses.map((s) => ({ value: s.key, label: s.nome }))}
                />
              </Field>
              <Field label="Rodadas" htmlFor="act-status-rod">
                <NumberInput
                  id="act-status-rod"
                  placeholder="∞"
                  value={statusRod}
                  onChange={(e) => setStatusRod(e.target.value)}
                />
              </Field>
            </div>
            <div>
              <Button
                variant="secondary"
                icon="plus"
                disabled={disabled || !statusDef}
                onClick={() =>
                  void run(`Condição ${statusDef!.nome}`, (s) =>
                    applyStatus(s, statusDef!, toNum(statusRod)),
                  )
                }
              >
                Aplicar condição
              </Button>
            </div>
          </Card>
        </section>
      </div>

      {log.length > 0 && (
        <section className="acts-result" aria-label="Resultado">
          <Icon name="check" size={18} />
          <ul>
            {log.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
