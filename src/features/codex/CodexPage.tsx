import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../app/auth/context';
import { whenIdle } from '../../lib/idle';
import { PHONE, useMediaQuery } from '../../ui/useMediaQuery';
import { useConfidants, type Confidant } from '../campaign/confidants';
import { ARCANAS } from '../sheet/schema';
import { sheetHref } from '../sheet/sheetRoute';
import {
  createNpcSheet,
  moveNpc,
  setSheetOfNpc,
  sheetOfNpc,
  useNpcSheets,
} from '../npcSheets/npcSheets';
import {
  addGroup,
  addMissingPortraitThumb,
  createNpc,
  deleteNpc,
  filterNpcs,
  groupsOf,
  loadSecret,
  MAX_GROUPS,
  portraitPath,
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
import {
  BottomSheet,
  Button,
  EmptyState,
  Icon,
  Loading,
  Meter,
  SkeletonHead,
  SkeletonRows,
  SkeletonSheet,
  Tip,
  useConfirm,
} from '../../ui';

type NpcSheets = ReturnType<typeof useNpcSheets>;

const arcanaName = (i: number | null) => (i === null ? '' : (ARCANAS[i] ?? ''));

/** NPCs and Confidants. Players see the revealed ones; the GM edits and keeps secret notes. */
export function CodexPage() {
  const isGm = useAuth().profile?.role === 'gm';
  const { npcs, setNpcs } = useNpcs();
  const { confidants } = useConfidants();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Phones: the picked NPC opens in a bottom sheet over the list. Closing keeps the pick, so
  // the sheet still shows it while it slides away.
  const phone = useMediaQuery(PHONE);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [q, setQ] = useState('');
  const [grupo, setGrupo] = useState('');
  const [soConfidentes, setSoConfidentes] = useState(false);
  useBackfillThumbs(isGm ? npcs : null, setNpcs);
  const npcSheets = useNpcSheets(isGm);

  if (!npcs) {
    return (
      <Loading>
        <SkeletonHead />
        <div className="vg-sk-split">
          <SkeletonRows rows={4} lead={52} sheets />
          <SkeletonSheet lines={4} />
        </div>
      </Loading>
    );
  }
  const shown = filterNpcs(npcs, { q, grupo, soConfidentes });
  const selected = npcs.find((n) => n.id === selectedId) ?? null;
  const groups = groupsOf(npcs);

  const patch = (id: string, changes: NpcChanges) =>
    setNpcs((l) => l?.map((n) => (n.id === id ? { ...n, ...changes } : n)) ?? l);

  const detail = selected ? (
    isGm ? (
      <NpcEditor
        key={selected.id}
        npc={selected}
        groups={groups}
        npcSheets={npcSheets}
        rank={rankOf(confidants, selected, isGm)}
        onPatch={(c) => patch(selected.id, c)}
        onDeleted={() => {
          setNpcs((l) => l?.filter((n) => n.id !== selected.id) ?? l);
          setSelectedId(null);
          setSheetOpen(false);
        }}
      />
    ) : (
      <NpcView npc={selected} rank={rankOf(confidants, selected, isGm)} />
    )
  ) : (
    <section className="card codex-detail codex-detail-empty">
      <p className="small">Escolha um NPC para ver os detalhes.</p>
    </section>
  );

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title page-title-tip">
            Personagens
            <Tip label="Ajuda: sobre esta página">
              {isGm
                ? 'Os jogadores só veem os NPCs revelados. Notas secretas são só suas.'
                : 'As pessoas (e outros seres) que o grupo conheceu.'}
            </Tip>
          </h1>
        </div>
        {isGm && (
          <div className="page-actions">
            <NewNpc
              onCreated={(n) => {
                setNpcs((l) => [...(l ?? []), n]);
                setSelectedId(n.id);
                setSheetOpen(true);
              }}
            />
          </div>
        )}
      </header>

      <div className="codex-layout">
        <section className="codex-list" aria-label="Lista de NPCs">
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
          {shown.length === 0 ? (
            <EmptyState
              icon="npcs"
              title={npcs.length === 0 ? 'Nenhum NPC ainda.' : 'Nenhum NPC com esses filtros.'}
            />
          ) : (
            <ul className="codex-rows">
              {shown.map((n) => (
                <li key={n.id}>
                  <NpcCard
                    npc={n}
                    rank={rankOf(confidants, n, isGm)}
                    selected={n.id === selectedId && (!phone || sheetOpen)}
                    onClick={() => {
                      setSelectedId(n.id);
                      setSheetOpen(true);
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        {!phone && detail}
      </div>
      {phone && (
        <BottomSheet
          open={sheetOpen && selected !== null}
          onClose={() => setSheetOpen(false)}
          label={selected?.nome ?? 'Personagem'}
          tall={isGm}
          aboveBar
        >
          {selected && detail}
        </BottomSheet>
      )}
    </>
  );
}

/** Portraits whose missing thumbnail was already attempted in this tab (no retry loops). */
const thumbTried = new Set<string>();

/** GM: portraits from before list thumbnails get one, once, while the browser is idle. */
function useBackfillThumbs(
  npcs: Npc[] | null,
  setNpcs: (fn: (l: Npc[] | null) => Npc[] | null) => void,
) {
  const missing = npcs?.filter((n) => n.retrato && !n.retrato_thumb && !thumbTried.has(n.id));
  const key = missing?.map((n) => n.id).join() ?? '';
  useEffect(() => {
    if (!key || !missing) return;
    let cancelled = false;
    const cancelIdle = whenIdle(async () => {
      for (const n of missing) {
        if (cancelled) return;
        thumbTried.add(n.id);
        const thumb = await addMissingPortraitThumb(n);
        if (thumb && !cancelled) {
          setNpcs((l) => l?.map((x) => (x.id === n.id ? { ...x, retrato_thumb: thumb } : x)) ?? l);
        }
      }
    });
    return () => {
      cancelled = true;
      cancelIdle();
    };
    // key stands for missing (same rows).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** The party's bond with this Confidant (players only; the GM edits it on the GM page). */
function rankOf(confidants: Confidant[] | null, n: Npc, isGm: boolean): number | null {
  if (isGm || !n.confidente || n.arcana === null) return null;
  return confidants?.find((c) => c.arcana === n.arcana)?.rank ?? null;
}

function Portrait({ path, name, size }: { path: string | null; name: string; size: 'sm' | 'lg' }) {
  const url = usePortraitUrl(path);
  return (
    <div className={`codex-portrait codex-portrait-${size}`}>
      {url ? (
        <img
          src={url}
          alt={`Retrato de ${name}`}
          decoding="async"
          loading={size === 'sm' ? 'lazy' : undefined}
        />
      ) : (
        <span>{name.slice(0, 1)}</span>
      )}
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
      <Portrait path={portraitPath(npc)} name={npc.nome} size="sm" />
      <span className="codex-card-text">
        {npc.grupos.length > 0 && <span className="codex-card-group">{npc.grupos.join(', ')}</span>}
        <strong>{npc.nome}</strong>
        {npc.descricao && <span className="codex-card-short">{npc.descricao}</span>}
        {npc.confidente && (
          <span className="codex-card-conf">
            <Icon name="confidants" size={16} />
            Confidente · {arcanaName(npc.arcana).split(' · ')[1]}
            {rank !== null ? ` · Rank ${rank}` : ''}
          </span>
        )}
        {npc.oculto && <span className="sr-only">Oculto dos jogadores</span>}
      </span>
    </button>
  );
}

function NpcView({ npc, rank }: { npc: Npc; rank: number | null }) {
  return (
    <section className="card codex-detail" aria-label={npc.nome}>
      {npc.grupos.length > 0 && <p className="eyebrow codex-eyebrow">{npc.grupos.join(', ')}</p>}
      <h2 className="codex-name">{npc.nome}</h2>
      <Portrait path={portraitPath(npc)} name={npc.nome} size="lg" />
      {npc.descricao ? (
        <p className="codex-desc">{npc.descricao}</p>
      ) : (
        <p className="small">Sem descrição.</p>
      )}
      {npc.confidente && (
        <div className="codex-conf">
          <p className="body-strong codex-conf-line">
            <Icon name="confidants" size={18} />
            Confidente · {arcanaName(npc.arcana)}
          </p>
          {rank !== null && <Meter label="Vínculo" value={rank} max={99} tone="glow" compact />}
        </div>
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
      <Button type="submit" icon="plus" disabled={!nome.trim()}>
        Novo NPC
      </Button>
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
  npcSheets,
  rank,
  onPatch,
  onDeleted,
}: {
  npc: Npc;
  groups: string[];
  npcSheets: NpcSheets;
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
  const descricao = useDraft(npc.descricao, (v) => void save({ descricao: v }));

  async function portrait(file: File) {
    setBusy(true);
    try {
      const paths = await uploadPortrait(npc.id, file);
      const old = [npc.retrato, npc.retrato_thumb];
      await save(paths);
      await removePortrait(...old);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card codex-detail" aria-label={npc.nome}>
      <div className="codex-reveal">
        <span className="small">
          {npc.oculto ? (
            <>
              <b>Oculto</b> · só você vê
            </>
          ) : (
            <>
              <b>Revelado</b> · os jogadores veem
            </>
          )}
        </span>
        <Button variant="ghost" size="sm" onClick={() => void save({ oculto: !npc.oculto })}>
          {npc.oculto ? 'Revelar aos jogadores' : 'Ocultar dos jogadores'}
        </Button>
      </div>
      <div className="codex-editor-head">
        <div className="codex-portrait-col">
          <Portrait path={portraitPath(npc)} name={npc.nome} size="lg" />
          <label className="codex-file vg-btn vg-btn-ghost vg-btn-sm">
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
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                const old = [npc.retrato, npc.retrato_thumb];
                await save({ retrato: null, retrato_thumb: null });
                await removePortrait(...old);
              }}
            >
              Tirar retrato
            </Button>
          )}
        </div>
        <div className="codex-editor-names">
          <label className="label">
            Nome
            <input className="input" maxLength={80} {...nome} />
          </label>
          <GroupsField
            grupos={npc.grupos}
            suggestions={groups}
            onChange={(grupos) => void save({ grupos })}
          />
        </div>
      </div>
      <NpcSheetField npc={npc} npcSheets={npcSheets} />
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
        <p className="small">Para ser Confidente, escolha a Arcana. É opcional.</p>
      )}
      <label className="label">
        Descrição (os jogadores veem)
        <textarea className="input" rows={5} maxLength={4000} {...descricao} />
      </label>
      <SecretNotes npcId={npc.id} />
      {error && <p className="form-error">{error}</p>}
      <Button
        variant="ghost"
        size="sm"
        icon="trash"
        className="codex-delete"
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
        Apagar personagem
      </Button>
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
        <span className="codex-secret-title">
          <Icon name="moon" size={16} />
          Notas secretas
        </span>
        <span className="small" role="status">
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

/** The NPC's groups: a dash list (x takes it out of one), a field (groups in use suggested) to add. */
function GroupsField({
  grupos,
  suggestions,
  onChange,
}: {
  grupos: string[];
  suggestions: string[];
  onChange: (grupos: string[]) => void;
}) {
  const [text, setText] = useState('');
  const next = addGroup(grupos, text);
  const add = () => {
    if (!next) return;
    onChange(next);
    setText('');
  };
  return (
    <div className="label codex-groups">
      Grupos
      {grupos.length > 0 && (
        <ul className="codex-group-list" aria-label="Grupos do NPC">
          {grupos.map((g) => (
            <li key={g}>
              <span className="codex-group-name">{g}</span>
              <Button
                variant="ghost"
                size="sm"
                icon="close"
                aria-label={`Tirar do grupo ${g}`}
                onClick={() => onChange(grupos.filter((x) => x !== g))}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="codex-group-add">
        <input
          className="input"
          aria-label="Novo grupo"
          maxLength={40}
          list="codex-groups"
          placeholder={grupos.length ? 'Outro grupo' : 'Ex.: Escola, Metaverso'}
          disabled={grupos.length >= MAX_GROUPS}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            add();
          }}
        />
        <Button
          variant="secondary"
          size="sm"
          icon="plus"
          aria-label="Adicionar grupo"
          disabled={!next}
          onClick={add}
        />
      </div>
      <datalist id="codex-groups">
        {suggestions
          .filter((g) => !grupos.includes(g))
          .map((g) => (
            <option key={g} value={g} />
          ))}
      </datalist>
    </div>
  );
}

/**
 * GM: the NPC sheet this NPC uses (one sheet can serve several NPCs), opened from here, or a
 * new one made from the NPC (its name and Arcana come along).
 */
function NpcSheetField({ npc, npcSheets }: { npc: Npc; npcSheets: NpcSheets }) {
  const { sheets, setSheets, reload, error: loadError } = npcSheets;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = sheets ? sheetOfNpc(sheets, npc.id) : undefined;

  async function choose(sheetId: string | null) {
    setError(null);
    setSheets((l) => (l ? moveNpc(l, npc.id, sheetId) : l));
    try {
      await setSheetOfNpc(npc.id, sheetId);
    } catch (e) {
      setError((e as Error).message);
      void reload();
    }
  }

  async function create() {
    setBusy(true);
    setError(null);
    try {
      await createNpcSheet({ nome: npc.nome, npcId: npc.id, arcana: npc.arcana });
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="codex-sheet">
      <div className="codex-sheet-row">
        <label className="label codex-sheet-select">
          Ficha
          <select
            className="input"
            aria-label="Ficha"
            value={current?.id ?? ''}
            disabled={!sheets || busy}
            onChange={(e) => void choose(e.target.value || null)}
          >
            <option value="">{sheets ? 'Nenhuma' : 'Carregando…'}</option>
            {(sheets ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {current && (
          <Link
            to={sheetHref(current.id, 'ficha', true)}
            className="vg-btn vg-btn-ghost vg-btn-sm"
            aria-label={`Abrir a ficha ${current.name}`}
          >
            <Icon name="sheet" size={16} />
            <span className="vg-btn-label">Abrir</span>
          </Link>
        )}
        <Button
          variant="secondary"
          size="sm"
          icon="plus"
          disabled={!sheets || busy}
          aria-label="Nova ficha"
          onClick={() => void create()}
        >
          {busy ? 'Criando…' : 'Nova'}
        </Button>
      </div>
      {(error ?? loadError) && <span className="form-error">{error ?? loadError}</span>}
    </div>
  );
}
