import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../app/auth/context';
import { useConfidants, type Confidant } from '../campaign/confidants';
import { ARCANAS } from '../sheet/schema';
import {
  createNpc,
  deleteNpc,
  filterNpcs,
  groupsOf,
  loadSecret,
  removePortrait,
  saveSecret,
  updateNpc,
  uploadPortrait,
  usePortraitUrl,
  useNpcs,
  type Npc,
  type NpcChanges,
} from './codex';
import '../sheet/sheet.css';
import './codex.css';
import { Tip, useConfirm } from '../../ui';

const arcanaName = (i: number | null) => (i === null ? '' : (ARCANAS[i] ?? ''));

/** NPCs and Confidants. Players see the revealed ones; the GM edits and keeps secret notes. */
export function CodexPage() {
  const isGm = useAuth().profile?.role === 'gm';
  const { npcs, setNpcs } = useNpcs();
  const { confidants } = useConfidants();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [grupo, setGrupo] = useState('');
  const [soConfidentes, setSoConfidentes] = useState(false);

  if (!npcs) return <p className="hint">Carregando…</p>;
  const shown = filterNpcs(npcs, { q, grupo, soConfidentes });
  const selected = npcs.find((n) => n.id === selectedId) ?? null;
  const groups = groupsOf(npcs);

  const patch = (id: string, changes: NpcChanges) =>
    setNpcs((l) => l?.map((n) => (n.id === id ? { ...n, ...changes } : n)) ?? l);

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Quem o grupo conheceu</p>
          <h1 className="page-title page-title-tip">
            NPCs
            <Tip label="Ajuda: sobre esta página">
              {isGm
                ? 'Os jogadores só veem os NPCs revelados. Notas secretas são só suas.'
                : 'As pessoas (e outros seres) que o grupo conheceu.'}
            </Tip>
          </h1>
        </div>
      </header>

      <div className="codex-layout">
        <section className="card codex-list" aria-label="Lista de NPCs">
          <div className="codex-filters">
            <label className="label codex-q">
              Buscar
              <input
                className="input"
                type="search"
                value={q}
                placeholder="Nome, grupo, descrição…"
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            {groups.length > 0 && (
              <label className="label">
                Grupo
                <select className="input" value={grupo} onChange={(e) => setGrupo(e.target.value)}>
                  <option value="">Todos</option>
                  {groups.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="dice-check">
              <input
                type="checkbox"
                checked={soConfidentes}
                onChange={(e) => setSoConfidentes(e.target.checked)}
              />
              Só Confidentes
            </label>
          </div>
          {isGm && (
            <NewNpc
              onCreated={(n) => {
                setNpcs((l) => [...(l ?? []), n]);
                setSelectedId(n.id);
              }}
            />
          )}
          {shown.length === 0 ? (
            <p className="hint">
              {npcs.length === 0 ? 'Nenhum NPC ainda.' : 'Nenhum NPC com esses filtros.'}
            </p>
          ) : (
            <ul className="codex-grid">
              {shown.map((n) => (
                <li key={n.id}>
                  <NpcCard
                    npc={n}
                    rank={rankOf(confidants, n)}
                    selected={n.id === selectedId}
                    onClick={() => setSelectedId(n.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        {selected ? (
          isGm ? (
            <NpcEditor
              key={selected.id}
              npc={selected}
              groups={groups}
              rank={rankOf(confidants, selected)}
              onPatch={(c) => patch(selected.id, c)}
              onDeleted={() => {
                setNpcs((l) => l?.filter((n) => n.id !== selected.id) ?? l);
                setSelectedId(null);
              }}
            />
          ) : (
            <NpcView npc={selected} rank={rankOf(confidants, selected)} />
          )
        ) : (
          <section className="card codex-detail">
            <p className="hint">Escolha um NPC para ver os detalhes.</p>
          </section>
        )}
      </div>
    </>
  );
}

function rankOf(confidants: Confidant[] | null, n: Npc): number | null {
  if (!n.confidente || n.arcana === null) return null;
  return confidants?.find((c) => c.arcana === n.arcana)?.rank ?? null;
}

function Portrait({ path, name, size }: { path: string | null; name: string; size: 'sm' | 'lg' }) {
  const url = usePortraitUrl(path);
  return (
    <div className={`codex-portrait codex-portrait-${size}`}>
      {url ? <img src={url} alt={`Retrato de ${name}`} /> : <span>{name.slice(0, 1)}</span>}
    </div>
  );
}

function NpcCard({
  npc,
  rank,
  selected,
  onClick,
}: {
  npc: Npc;
  rank: number | null;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`codex-card ${selected ? 'is-selected' : ''} ${npc.oculto ? 'is-hidden' : ''}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      <Portrait path={npc.retrato} name={npc.nome} size="sm" />
      <span className="codex-card-text">
        <strong>{npc.nome}</strong>
        <span className="hint">
          {[npc.grupo, arcanaName(npc.arcana).split(' · ')[1]].filter(Boolean).join(' · ') || '—'}
        </span>
        <span className="codex-badges">
          {npc.confidente && (
            <span className="badge">Confidente{rank !== null ? ` · Rank ${rank}` : ''}</span>
          )}
          {npc.oculto && <span className="badge badge-soft">Oculto</span>}
        </span>
      </span>
    </button>
  );
}

function NpcView({ npc, rank }: { npc: Npc; rank: number | null }) {
  return (
    <section className="card codex-detail" aria-label={npc.nome}>
      <Portrait path={npc.retrato} name={npc.nome} size="lg" />
      <h2 className="codex-name">{npc.nome}</h2>
      <p className="hint">
        {[npc.grupo, arcanaName(npc.arcana)].filter(Boolean).join(' · ')}
        {npc.confidente && ` · Confidente${rank !== null ? `, Rank ${rank}` : ''}`}
      </p>
      {npc.descricao ? (
        <p className="codex-desc">{npc.descricao}</p>
      ) : (
        <p className="hint">Sem descrição.</p>
      )}
    </section>
  );
}

function NewNpc({ onCreated }: { onCreated: (n: Npc) => void }) {
  const [nome, setNome] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = nome.trim();
    if (!name) return;
    setNome('');
    try {
      onCreated(await createNpc(name));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
      setNome(name);
    }
  }
  return (
    <form className="codex-new" onSubmit={(e) => void submit(e)} aria-label="Novo NPC">
      <input
        className="input"
        value={nome}
        maxLength={80}
        placeholder="Nome do novo NPC"
        aria-label="Nome do novo NPC"
        onChange={(e) => setNome(e.target.value)}
      />
      <button type="submit" className="btn" disabled={!nome.trim()}>
        + Novo NPC
      </button>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}

/**
 * A text field saved as you type (after a short pause) and when it loses focus, so players
 * see the change live. While typing, the field keeps your text even if an update arrives.
 */
function useDraft(value: string, save: (v: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<string | null>(null);
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  const flush = () => {
    clearTimeout(timer.current);
    if (pending.current !== null) {
      const v = pending.current;
      pending.current = null;
      saveRef.current(v);
    }
  };
  // Switching to another NPC (unmount) still saves what was typed.
  useEffect(() => flush, []);

  return {
    value: draft ?? value,
    onChange: (e: { target: { value: string } }) => {
      const v = e.target.value;
      setDraft(v);
      pending.current = v;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 600);
    },
    onBlur: () => {
      flush();
      setDraft(null);
    },
  };
}

function NpcEditor({
  npc,
  groups,
  rank,
  onPatch,
  onDeleted,
}: {
  npc: Npc;
  groups: string[];
  rank: number | null;
  onPatch: (c: NpcChanges) => void;
  onDeleted: () => void;
}) {
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(changes: NpcChanges) {
    const before: NpcChanges = Object.fromEntries(
      Object.keys(changes).map((k) => [k, npc[k as keyof Npc]]),
    );
    onPatch(changes);
    const err = await updateNpc(npc.id, changes);
    setError(err);
    if (err) onPatch(before);
  }

  const nome = useDraft(npc.nome, (v) => v.trim() && void save({ nome: v.trim() }));
  const grupo = useDraft(npc.grupo, (v) => void save({ grupo: v.trim() }));
  const descricao = useDraft(npc.descricao, (v) => void save({ descricao: v }));

  async function portrait(file: File) {
    setBusy(true);
    try {
      const path = await uploadPortrait(npc.id, file);
      const old = npc.retrato;
      await save({ retrato: path });
      if (old) await removePortrait(old);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card codex-detail" aria-label={npc.nome}>
      <div className="codex-editor-head">
        <Portrait path={npc.retrato} name={npc.nome} size="lg" />
        <div className="stack-sm">
          <label className="btn-ghost btn-xs codex-file">
            {busy ? 'Enviando…' : npc.retrato ? 'Trocar retrato' : 'Enviar retrato'}
            <input
              type="file"
              accept="image/*"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void portrait(f);
              }}
            />
          </label>
          {npc.retrato && (
            <button
              type="button"
              className="btn-ghost btn-xs"
              onClick={async () => {
                const old = npc.retrato!;
                await save({ retrato: null });
                await removePortrait(old);
              }}
            >
              Tirar retrato
            </button>
          )}
          <button
            type="button"
            className={npc.oculto ? 'btn btn-sm' : 'btn-ghost btn-xs'}
            onClick={() => void save({ oculto: !npc.oculto })}
          >
            {npc.oculto ? 'Revelar aos jogadores' : 'Ocultar dos jogadores'}
          </button>
          <span className="hint">
            {npc.oculto ? 'Oculto: só você vê.' : 'Revelado: os jogadores veem.'}
          </span>
        </div>
      </div>

      <label className="label">
        Nome
        <input className="input" maxLength={80} {...nome} />
      </label>
      <label className="label">
        Grupo
        <input
          className="input"
          maxLength={40}
          list="codex-groups"
          placeholder="Ex.: Escola, Metaverso, Família"
          {...grupo}
        />
        <datalist id="codex-groups">
          {groups.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      </label>
      <div className="row-wrap">
        <label className="label codex-arcana">
          Arcana
          <select
            className="input"
            aria-label="Arcana"
            value={npc.arcana ?? ''}
            onChange={(e) => {
              const v = e.target.value === '' ? null : Number(e.target.value);
              void save(v === null ? { arcana: null, confidente: false } : { arcana: v });
            }}
          >
            <option value="">—</option>
            {ARCANAS.map((a, i) => (
              <option key={a} value={i}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label className="dice-check">
          <input
            type="checkbox"
            checked={npc.confidente}
            disabled={npc.arcana === null}
            onChange={(e) => void save({ confidente: e.target.checked })}
          />
          Confidente desta Arcana
          {npc.confidente && rank !== null ? ` (Rank ${rank})` : ''}
        </label>
      </div>
      {npc.arcana === null && (
        <p className="hint">Para ser Confidente, escolha a Arcana. É opcional.</p>
      )}
      <label className="label">
        Descrição (os jogadores veem)
        <textarea className="input" rows={5} maxLength={4000} {...descricao} />
      </label>
      <SecretNotes npcId={npc.id} />
      {error && <p className="form-error">{error}</p>}
      <button
        type="button"
        className="btn-ghost danger codex-delete"
        onClick={async () => {
          if (
            !(await confirm({
              title: `Apagar ${npc.nome} do fichário?`,
              tone: 'danger',
              confirmLabel: 'Apagar',
            }))
          )
            return;
          await deleteNpc(npc);
          onDeleted();
        }}
      >
        Apagar NPC
      </button>
    </section>
  );
}

function SecretNotes({ npcId }: { npcId: string }) {
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void loadSecret(npcId).then((t) => !cancelled && setText(t));
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
    };
  }, [npcId]);

  return (
    <label className="label codex-secret">
      <span className="codex-secret-head">
        Notas secretas
        <span className="hint" role="status">
          {text === null
            ? 'Carregando…'
            : status === 'saving'
              ? 'Salvando…'
              : status === 'error'
                ? 'Erro ao salvar'
                : 'Só você vê · salvo'}
        </span>
      </span>
      <textarea
        className="input"
        rows={5}
        value={text ?? ''}
        disabled={text === null}
        placeholder="Segredos, planos, o que os jogadores ainda não sabem…"
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          setStatus('saving');
          clearTimeout(timer.current);
          timer.current = setTimeout(async () => {
            setStatus((await saveSecret(npcId, v)) ? 'error' : 'saved');
          }, 700);
        }}
      />
    </label>
  );
}
