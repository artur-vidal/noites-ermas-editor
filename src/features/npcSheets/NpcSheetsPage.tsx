import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import {
  Button,
  Card,
  CardLink,
  EmptyState,
  Icon,
  Loading,
  SkeletonCards,
  Tip,
  useConfirm,
} from '../../ui';
import { useNpcs, type Npc } from '../codex/codex';
import { sheetHref } from '../sheet/sheetRoute';
import { createNpcSheet, deleteNpcSheet, useNpcSheets, type NpcSheet } from './npcSheets';
import './npcSheets.css';

/** GM page: sheets for the active NPCs (PV, attributes, Graus, class, Personas, notes). */
export function NpcSheetsPage() {
  const { sheets, error, reload } = useNpcSheets();
  const { npcs } = useNpcs();
  const byId = new Map((npcs ?? []).map((n) => [n.id, n]));
  const linked = new Set((sheets ?? []).flatMap((s) => s.npc_ids));

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Mundo</p>
          <h1 className="page-title page-title-tip">
            Fichas de NPC
            <Tip label="Ajuda: sobre esta página">
              Fichas dos NPCs ativos na história, só suas: os jogadores nunca as veem. PV,
              atributos, Graus sociais definidos por você, classe, Personas e anotações.
            </Tip>
          </h1>
        </div>
      </header>

      <div className="page-split">
        <section aria-label="Fichas de NPC" className="page-split-main">
          {error && <p className="form-error">{error}</p>}
          {!sheets ? (
            <Loading>
              <SkeletonCards count={3} min={240} />
            </Loading>
          ) : sheets.length === 0 ? (
            <Card>
              <EmptyState icon="sheet" title="Nenhuma ficha de NPC ainda.">
                Crie a primeira ao lado, ou pela página Personagens.
              </EmptyState>
            </Card>
          ) : (
            <div className="npcs-sheets-grid">
              {sheets.map((s, i) => (
                <SheetCard
                  key={s.id}
                  sheet={s}
                  index={i}
                  npcs={s.npc_ids.flatMap((id) => byId.get(id) ?? [])}
                  onDeleted={() => void reload()}
                />
              ))}
            </div>
          )}
        </section>
        <aside className="page-split-side">
          <NewNpcSheet npcs={(npcs ?? []).filter((n) => !linked.has(n.id))} />
        </aside>
      </div>
    </>
  );
}

function SheetCard({
  sheet,
  index,
  npcs,
  onDeleted,
}: {
  sheet: NpcSheet;
  index: number;
  /** The codex NPCs that use this sheet. */
  npcs: Npc[];
  onDeleted: () => void;
}) {
  const confirm = useConfirm();
  const [failed, setFailed] = useState<string | null>(null);
  const meta = [sheet.classe || 'Sem classe', sheet.nivel ? `Nv ${sheet.nivel}` : null]
    .filter(Boolean)
    .join(' · ');

  async function remove() {
    const ok = await confirm({
      title: `Apagar a ficha de ${sheet.name}?`,
      body: `A ficha, as Personas, as imagens e o histórico dela somem. ${
        npcs.length > 1 ? 'Os NPCs da lista continuam.' : 'O NPC da lista continua.'
      }`,
      confirmLabel: 'Apagar ficha',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteNpcSheet(sheet.id);
      onDeleted();
    } catch (e) {
      setFailed((e as Error).message);
    }
  }

  return (
    <div className="npcs-sheet-item">
      <CardLink to={sheetHref(sheet.id, 'ficha', true)} aria-label={`Abrir ${sheet.name}`}>
        <Card appear={index} eyebrow={meta} title={sheet.name}>
          <span className="small npcs-sheet-npc">
            {npcs.length ? (
              <>
                <Icon name="npcs" size={14} />{' '}
                {npcs.map((n) => n.nome + (n.confidente ? ' (Confidente)' : '')).join(', ')}
              </>
            ) : (
              'Sem NPC da lista'
            )}
          </span>
        </Card>
      </CardLink>
      <Button
        variant="ghost"
        size="sm"
        icon="trash"
        className="npcs-sheet-delete"
        aria-label={`Apagar a ficha de ${sheet.name}`}
        onClick={() => void remove()}
      />
      {failed && <p className="form-error">{failed}</p>}
    </div>
  );
}

/**
 * Name, and optionally a codex NPC without a sheet that will use it (its name and Arcana come
 * along). More NPCs join a sheet from the NPCs page.
 */
function NewNpcSheet({ npcs }: { npcs: Npc[] }) {
  const navigate = useNavigate();
  const [nome, setNome] = useState('');
  const [npcId, setNpcId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const npc = npcs.find((n) => n.id === npcId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = nome.trim() || npc?.nome || '';
    if (!name) return;
    setBusy(true);
    setError(null);
    try {
      const id = await createNpcSheet({ nome: name, npcId: npc?.id, arcana: npc?.arcana });
      void navigate(sheetHref(id, 'ficha', true));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Card title="Nova ficha">
      <form className="npcs-sheets-form" onSubmit={(e) => void submit(e)}>
        <label className="vg-field">
          <span className="vg-field-label">NPC da lista</span>
          <span className="vg-select">
            <select className="vg-input" value={npcId} onChange={(e) => setNpcId(e.target.value)}>
              <option value="">Nenhum</option>
              {npcs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.nome}
                </option>
              ))}
            </select>
            <Icon name="chevron-right" size={16} className="vg-select-caret" />
          </span>
        </label>
        <label className="vg-field">
          <span className="vg-field-label">Nome na ficha</span>
          <input
            className="vg-input"
            value={nome}
            maxLength={80}
            placeholder={npc?.nome ?? 'ex.: Aurélio Vargas'}
            onChange={(e) => setNome(e.target.value)}
          />
        </label>
        <Button type="submit" icon="plus" disabled={busy || !(nome.trim() || npc)}>
          Criar ficha
        </Button>
        {error && <p className="form-error">{error}</p>}
      </form>
    </Card>
  );
}
