import { Link } from 'react-router';
import { useRef, useState, type FormEvent } from 'react';
import { DICE } from '../../rules/statuses';
import { listsApi, useGameLists, useListRows, useSetHidden } from '../campaign/gameListsContext';
import { slugKey, type ListItemRow } from '../campaign/gameLists';
import { classDescription, foldName, parseClassesFile } from '../campaign/classDescription';
import { ElementIcon } from '../sheet/ElementIcon';
import type { ElementIconKey } from '../sheet/elements';
import { ClassArticle } from '../campaign/ClassDescriptionPage';
import '../sheet/sheet.css';
import './lists.css';
import { Button, Card, Stamp, Tabs, Tip, useConfirm } from '../../ui';
import { PHONE, useMediaQuery } from '../../ui/useMediaQuery';

type Kind = ListItemRow['kind'];
const KINDS: { kind: Kind; label: string }[] = [
  { kind: 'classe', label: 'Classes' },
  { kind: 'tipo', label: 'Tipos' },
  { kind: 'status', label: 'Status' },
];
const ICON_KEYS: ElementIconKey[] = [
  'physical',
  'gun',
  'fire',
  'ice',
  'electric',
  'wind',
  'psy',
  'nuclear',
  'bless',
  'curse',
  'almighty',
  'ailment',
  'healing',
  'assist',
  'passive',
  'intel',
];
const ATTRS = ['FOR', 'TEC', 'VIT', 'MAG', 'AGI', 'SOR'] as const;

/** GM: the book lists plus the table's own entries; hide book items, add/edit/remove custom ones. */
export function ListsPage() {
  const [kind, setKind] = useState<Kind>('classe');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ListItemRow | null>(null);

  async function run(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title page-title-tip">
            Listas
            <Tip label="Ajuda: sobre esta página">
              As listas do livro vêm prontas. Esconda o que a mesa não usa e crie itens próprios.
            </Tip>
          </h1>
        </div>
        {kind === 'classe' && (
          <div className="page-actions">
            <ImportClasses onResult={setNotice} onError={setError} />
            <Button
              variant="secondary"
              icon="plus"
              onClick={() => {
                setEditing(null);
                setCreating(true);
              }}
            >
              Nova classe
            </Button>
          </div>
        )}
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="form-notice" role="status">
          {notice}
        </p>
      )}
      <div>
        <Tabs
          items={KINDS.map((k) => ({ id: k.kind, label: k.label }))}
          value={kind}
          onChange={(k) => {
            setKind(k as Kind);
            setEditing(null);
            setCreating(false);
          }}
          label="Listas"
        >
          <Card className="lists-panel">
            {kind === 'classe' ? (
              <ClassBrowser
                run={run}
                form={
                  creating || editing ? (
                    <ItemForm
                      key={`classe-${editing?.id ?? 'new'}`}
                      kind="classe"
                      editing={editing}
                      run={run}
                      onDone={() => {
                        setEditing(null);
                        setCreating(false);
                      }}
                    />
                  ) : null
                }
                onEdit={(row) => {
                  setCreating(false);
                  setEditing(row);
                }}
              />
            ) : (
              <div className="cols">
                <div className="col col-main">
                  <ListTable kind={kind} run={run} onEdit={setEditing} />
                </div>
                <div className="col col-side">
                  <ItemForm
                    key={`${kind}-${editing?.id ?? 'new'}`}
                    kind={kind}
                    editing={editing}
                    run={run}
                    onDone={() => setEditing(null)}
                  />
                </div>
              </div>
            )}
          </Card>
        </Tabs>
      </div>
    </>
  );
}

/** Only the table's own entries are marked; the book's are the default. */
function SourceBadge({ source }: { source: 'livro' | 'mesa' }) {
  return source === 'mesa' ? <span className="src-badge mesa">Mesa</span> : null;
}

/**
 * GM: the class texts from the books (phrase, description, powers) come in a file built on the
 * GM's PC; each one goes into its class, replacing what was there.
 */
function ImportClasses({
  onResult,
  onError,
}: {
  onResult: (text: string | null) => void;
  onError: (text: string | null) => void;
}) {
  const confirm = useConfirm();
  const lists = useGameLists();
  const rows = useListRows();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    onResult(null);
    onError(null);
    try {
      const classes = parseClassesFile(await file.text());
      const ok = await confirm({
        title: `Importar as descrições de ${classes.length} classe(s)?`,
        body: 'O texto que já estiver nessas classes é substituído pelo do arquivo.',
        confirmLabel: 'Importar',
      });
      if (!ok) return;
      setBusy(true);
      const byName = new Map(lists.all.classes.map((c) => [foldName(c.name), c]));
      const missing: string[] = [];
      let saved = 0;
      for (const c of classes) {
        const entry = byName.get(foldName(c.nome));
        if (!entry) {
          missing.push(c.nome);
          continue;
        }
        const row = rows.find((r) => r.kind === 'classe' && r.key === entry.key);
        await listsApi.saveClassDescription(
          entry.key,
          entry.source === 'mesa',
          row?.id,
          row?.data ?? {},
          { frase: c.frase, descricao: c.descricao, secoes: c.secoes },
        );
        saved++;
      }
      onResult(
        `${saved} classe(s) com descrição importada.` +
          (missing.length ? ` Não estão nas listas: ${missing.join(', ')}.` : ''),
      );
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <>
      <Button variant="ghost" icon="backup" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Importando…' : 'Importar descrições'}
      </Button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        hidden
        aria-label="Arquivo de descrições de classe"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void load(f);
        }}
      />
    </>
  );
}

/** Listas → Classes: the classes on the left, the open one to read beside them. */
function ClassBrowser({
  run,
  form,
  onEdit,
}: {
  run: (fn: () => Promise<void>) => void;
  form: React.ReactNode;
  onEdit: (row: ListItemRow) => void;
}) {
  const confirm = useConfirm();
  const lists = useGameLists();
  const rows = useListRows();
  const setHidden = useSetHidden();
  const classes = lists.all.classes;
  const frases = new Map(
    rows
      .filter((r) => r.kind === 'classe')
      .map((r) => [r.key, classDescription(r.data).frase] as const),
  );
  const [open, setOpen] = useState<string | null>(null);
  const phone = useMediaQuery(PHONE);
  const current = classes.find((c) => c.key === open) ?? classes[0];
  const row = current
    ? rows.find((r) => r.kind === 'classe' && r.key === current.key && r.custom)
    : undefined;

  return (
    <div className="cls-browse">
      {/* Phones: a select, so the open class sits right under it instead of below the list. */}
      {phone ? (
        <label className="label cls-pick">
          Classe
          <select
            className="input"
            value={current?.key ?? ''}
            onChange={(e) => setOpen(e.target.value)}
          >
            {classes.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
                {c.hidden ? ' (escondida)' : ''}
                {c.source === 'mesa' ? ' · Mesa' : ''}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <nav className="cls-list" aria-label="Classes">
          {classes.map((c) => (
            <button
              key={c.key}
              type="button"
              className={`cls-list-item ${c.key === current?.key && !form ? 'is-open' : ''} ${c.hidden ? 'is-hidden' : ''}`}
              aria-current={c.key === current?.key && !form ? 'true' : undefined}
              onClick={() => setOpen(c.key)}
            >
              <span className="cls-list-text">
                <span className="body-strong">{c.name}</span>
                {frases.get(c.key) && <span className="cls-list-frase">“{frases.get(c.key)}”</span>}
                <span className="small">
                  {c.maxPersonas === null
                    ? 'sem limite'
                    : `até ${c.maxPersonas} Persona${c.maxPersonas === 1 ? '' : 's'}`}
                  {c.hidden ? ' · escondida' : ''}
                </span>
              </span>
              {c.source === 'mesa' && <Stamp tone="tide">Mesa</Stamp>}
            </button>
          ))}
        </nav>
      )}
      <div className="cls-main">
        {form ??
          (current && (
            <ClassArticle
              key={current.key}
              classKey={current.key}
              actions={
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      run(() =>
                        setHidden(
                          'classe',
                          current.key,
                          current.source === 'mesa',
                          !current.hidden,
                        ),
                      )
                    }
                  >
                    {current.hidden ? 'Mostrar' : 'Esconder'}
                  </Button>
                  {row && (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => onEdit(row)}>
                        Nome e Personas
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="trash"
                        aria-label={`Apagar ${current.name}`}
                        onClick={async () => {
                          if (
                            await confirm({
                              title: `Apagar "${current.name}"?`,
                              body: 'Fichas que usam continuam com o nome.',
                              tone: 'danger',
                              confirmLabel: 'Apagar',
                            })
                          ) {
                            run(() => listsApi.removeCustom(row.id));
                          }
                        }}
                      />
                    </>
                  )}
                </>
              }
            />
          ))}
      </div>
    </div>
  );
}

function ListTable({
  kind,
  run,
  onEdit,
}: {
  kind: Kind;
  run: (fn: () => Promise<void>) => void;
  onEdit: (row: ListItemRow) => void;
}) {
  const confirm = useConfirm();
  const lists = useGameLists();
  const rows = useListRows();
  const setHidden = useSetHidden();
  const rowFor = (key: string) => rows.find((r) => r.kind === kind && r.key === key && r.custom);

  const items: {
    key: string;
    name: string;
    source: 'livro' | 'mesa';
    hidden: boolean;
    detail: React.ReactNode;
  }[] =
    kind === 'classe'
      ? lists.all.classes.map((c) => ({
          ...c,
          detail: (
            <>
              {c.maxPersonas === null ? 'Personas: sem limite' : `Personas: até ${c.maxPersonas}`}
              {' · '}
              <Link to={`/classes/${encodeURIComponent(c.key)}`}>descrição</Link>
            </>
          ),
        }))
      : kind === 'tipo'
        ? lists.all.types.map((t) => ({
            ...t,
            detail: <ElementIcon icon={t.icon} label={t.icon ? t.name : 'sem ícone'} />,
          }))
        : lists.all.statuses.map((s) => ({
            key: s.key,
            name: s.nome,
            source: s.source,
            hidden: s.hidden,
            detail: `${s.categoria} · ${s.recuperacao === null ? 'automática' : `${s.recuperacao}%`} — ${s.resumo}`,
          }));

  return (
    <section className="card">
      <table className="table list-table">
        <tbody>
          {items.map((it) => {
            const row = rowFor(it.key);
            return (
              <tr key={it.key} className={it.hidden ? 'is-hidden' : ''}>
                <td className="list-name">
                  {it.name} <SourceBadge source={it.source} />
                  {it.hidden && <span className="hint"> (escondido)</span>}
                </td>
                <td className="list-detail">{it.detail}</td>
                <td className="table-actions">
                  {row && (
                    <button
                      type="button"
                      className="vg-btn vg-btn-secondary vg-btn-sm"
                      onClick={() => onEdit(row)}
                    >
                      Editar
                    </button>
                  )}
                  <button
                    type="button"
                    className="vg-btn vg-btn-secondary vg-btn-sm"
                    onClick={() =>
                      run(() => setHidden(kind, it.key, it.source === 'mesa', !it.hidden))
                    }
                  >
                    {it.hidden ? 'Mostrar' : 'Esconder'}
                  </button>
                  {row && (
                    <button
                      type="button"
                      className="vg-btn vg-btn-ghost is-danger vg-btn-sm"
                      aria-label={`Apagar ${it.name}`}
                      onClick={async () => {
                        if (
                          await confirm({
                            title: `Apagar "${it.name}"?`,
                            body: 'Fichas que usam continuam com o nome.',
                            tone: 'danger',
                            confirmLabel: 'Apagar',
                          })
                        ) {
                          run(() => listsApi.removeCustom(row.id));
                        }
                      }}
                    >
                      Apagar
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

const num = (v: string): number | null => {
  const n = Number(v.replace(',', '.'));
  return v.trim() === '' || !Number.isFinite(n) ? null : n;
};
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

function ItemForm({
  kind,
  editing,
  run,
  onDone,
}: {
  kind: Kind;
  editing: ListItemRow | null;
  run: (fn: () => Promise<void>) => void;
  onDone: () => void;
}) {
  const data = (editing?.data ?? {}) as Record<string, unknown>;
  const fx = (data.efeitos ?? {}) as Record<string, unknown>;
  const fxAttr = (fx.attr ?? {}) as Record<string, unknown>;

  const [nome, setNome] = useState(str(data.nome));
  const [maxPersonas, setMaxPersonas] = useState(str(data.maxPersonas));
  const [icon, setIcon] = useState(str(data.icon));
  const [categoria, setCategoria] = useState(str(data.categoria) || 'Outro');
  const [recuperacao, setRecuperacao] = useState(str(data.recuperacao));
  const [resumo, setResumo] = useState(str(data.resumo));
  const [attr, setAttr] = useState<Record<string, string>>(
    Object.fromEntries(ATTRS.map((a) => [a, str(fxAttr[a])])),
  );
  const [acertoQtd, setAcertoQtd] = useState(str(fx.acertoQtd));
  const [acertoDado, setAcertoDado] = useState(str(fx.acertoDado));
  const [esquivaQtd, setEsquivaQtd] = useState(str(fx.esquivaQtd));
  const [esquivaDado, setEsquivaDado] = useState(str(fx.esquivaDado));
  const [semEsquiva, setSemEsquiva] = useState(fx.semEsquiva === true);
  const [movMeio, setMovMeio] = useState(fx.movimentoMult === 0.5);
  const [dano, setDano] = useState(str(fx.danoPorTurnoPct));

  function build(): Record<string, unknown> {
    if (kind === 'classe') return { nome: nome.trim(), maxPersonas: num(maxPersonas) };
    if (kind === 'tipo') return { nome: nome.trim(), icon: icon || null };
    const attrOut = Object.fromEntries(
      ATTRS.map((a) => [a, num(attr[a] ?? '')]).filter(([, v]) => v),
    );
    return {
      nome: nome.trim(),
      categoria,
      recuperacao: num(recuperacao),
      resumo: resumo.trim(),
      efeitos: {
        attr: attrOut,
        acertoQtd: num(acertoQtd),
        acertoDado: num(acertoDado),
        esquivaQtd: num(esquivaQtd),
        esquivaDado: num(esquivaDado),
        semEsquiva,
        movimentoMult: movMeio ? 0.5 : 1,
        danoPorTurnoPct: num(dano),
      },
    };
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    const payload = build();
    run(async () => {
      if (editing) await listsApi.updateCustom(editing.id, payload);
      else await listsApi.addCustom(kind, slugKey(nome), payload);
      onDone();
    });
  }

  const label = KINDS.find((k) => k.kind === kind)!.label.toLowerCase();
  const dieSteps = [-2, -1, 1, 2];

  return (
    <form className="card" onSubmit={submit} aria-label={editing ? 'Editar item' : 'Novo item'}>
      <h2 className="card-title">{editing ? `Editar ${nome || 'item'}` : `Novo em ${label}`}</h2>
      <div>
        <label className="label" htmlFor="li-nome">
          Nome
        </label>
        <input
          id="li-nome"
          className="input"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          required
        />
      </div>

      {kind === 'classe' && (
        <div>
          <label className="label" htmlFor="li-max">
            Limite de Personas (vazio = sem limite)
          </label>
          <input
            id="li-max"
            className="input num"
            inputMode="numeric"
            value={maxPersonas}
            onChange={(e) => setMaxPersonas(e.target.value)}
          />
        </div>
      )}

      {kind === 'tipo' && (
        <div>
          <label className="label" htmlFor="li-icon">
            Ícone
          </label>
          <select
            id="li-icon"
            className="input"
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
          >
            <option value="">Sem ícone</option>
            {ICON_KEYS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          {icon && (
            <p className="hint">
              <ElementIcon icon={icon as ElementIconKey} label={icon} />
            </p>
          )}
        </div>
      )}

      {kind === 'status' && (
        <>
          <div className="row-wrap">
            <div style={{ flex: '1 1 120px' }}>
              <label className="label" htmlFor="li-cat">
                Categoria
              </label>
              <select
                id="li-cat"
                className="input"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
              >
                {['Mental', 'Nervoso', 'Misto', 'Outro'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <label className="label" htmlFor="li-rec">
                Recuperação % (vazio = automática)
              </label>
              <input
                id="li-rec"
                className="input num"
                inputMode="numeric"
                value={recuperacao}
                onChange={(e) => setRecuperacao(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="li-resumo">
              Resumo
            </label>
            <textarea
              id="li-resumo"
              className="input"
              rows={2}
              value={resumo}
              onChange={(e) => setResumo(e.target.value)}
            />
          </div>
          <fieldset className="fx">
            <legend className="label">Efeitos automáticos</legend>
            <div className="fx-attrs">
              {ATTRS.map((a) => (
                <label key={a} className="fx-field">
                  <span>{a}</span>
                  <input
                    className="input num input-sm"
                    inputMode="numeric"
                    value={attr[a] ?? ''}
                    onChange={(e) => setAttr({ ...attr, [a]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <div className="fx-attrs">
              <label className="fx-field">
                <span>Dados de acerto</span>
                <input
                  className="input num input-sm"
                  value={acertoQtd}
                  onChange={(e) => setAcertoQtd(e.target.value)}
                />
              </label>
              <label className="fx-field">
                <span>Dado de acerto</span>
                <select
                  className="input input-sm"
                  value={acertoDado}
                  onChange={(e) => setAcertoDado(e.target.value)}
                >
                  <option value="">—</option>
                  {dieSteps.map((s) => (
                    <option key={s} value={s}>
                      {s > 0 ? `+${s}` : s} ({DICE[2 + s]})
                    </option>
                  ))}
                </select>
              </label>
              <label className="fx-field">
                <span>Dados de esquiva</span>
                <input
                  className="input num input-sm"
                  value={esquivaQtd}
                  onChange={(e) => setEsquivaQtd(e.target.value)}
                />
              </label>
              <label className="fx-field">
                <span>Dado de esquiva</span>
                <select
                  className="input input-sm"
                  value={esquivaDado}
                  onChange={(e) => setEsquivaDado(e.target.value)}
                >
                  <option value="">—</option>
                  {dieSteps.map((s) => (
                    <option key={s} value={s}>
                      {s > 0 ? `+${s}` : s} ({DICE[2 + s]})
                    </option>
                  ))}
                </select>
              </label>
              <label className="fx-field">
                <span>Dano/turno (% PV máx.)</span>
                <input
                  className="input num input-sm"
                  value={dano}
                  onChange={(e) => setDano(e.target.value)}
                />
              </label>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={semEsquiva}
                onChange={(e) => setSemEsquiva(e.target.checked)}
              />
              <span>Não pode esquivar</span>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={movMeio}
                onChange={(e) => setMovMeio(e.target.checked)}
              />
              <span>Movimento pela metade</span>
            </label>
          </fieldset>
        </>
      )}

      <div className="row-actions">
        <button type="submit" className="vg-btn vg-btn-primary vg-btn-md">
          {editing ? 'Salvar' : 'Adicionar'}
        </button>
        {editing && (
          <button type="button" className="vg-btn vg-btn-secondary vg-btn-sm" onClick={onDone}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
