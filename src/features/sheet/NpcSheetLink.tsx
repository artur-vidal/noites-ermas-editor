import { useState } from 'react';
import { Link } from 'react-router';
import { Button, Meter, Tip } from '../../ui';
import { useNpcs, type Npc } from '../codex/codex';
import { addConfidant, RANK_MAX, updateConfidant, useConfidants } from '../campaign/confidants';
import { ARCANAS } from './schema';

/** The codex NPCs that use this NPC sheet (header field). They pick their sheet on the NPCs page. */
export function NpcSheetNpcs({ npcIds }: { npcIds: string[] | undefined }) {
  const { npcs } = useNpcs();
  const names =
    npcIds && npcs ? npcIds.flatMap((id) => npcs.find((n) => n.id === id)?.nome ?? []) : null;
  return (
    <label className="vg-field sheet-field npc-link-field">
      <span className="vg-field-label">NPCs da lista</span>
      <input
        className="vg-input"
        readOnly
        value={names?.join(', ') ?? ''}
        placeholder={names ? 'Nenhum (escolha na página Personagens)' : 'Carregando…'}
        title={
          names?.length ? names.join(', ') : 'A ficha de cada NPC se escolhe na página Personagens.'
        }
      />
    </label>
  );
}

/**
 * The bond with the party of each Confidant that uses this sheet: the same rank the
 * Confidentes page edits (one number for the whole party).
 */
export function NpcBond({ npcIds }: { npcIds: string[] | undefined }) {
  const { npcs } = useNpcs();
  const confidants = (npcs ?? []).filter(
    (n): n is Npc & { arcana: number } =>
      !!npcIds?.includes(n.id) && n.confidente && n.arcana !== null,
  );
  return confidants.map((n) => <BondRow key={n.id} npc={n} />);
}

function parseRank(text: string): number | undefined {
  const t = text.trim();
  if (t === '') return 0;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= RANK_MAX ? n : undefined;
}

function BondRow({ npc }: { npc: Npc & { arcana: number } }) {
  const { confidants, put } = useConfidants();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const row = confidants?.find((c) => c.arcana === npc.arcana);
  const arcana = ARCANAS[npc.arcana] ?? '';

  if (!confidants) return null;

  if (!row) {
    return (
      <div className="npc-bond">
        <span className="vg-field-label">Vínculo · {arcana}</span>
        <Button
          size="sm"
          variant="secondary"
          icon="plus"
          onClick={() =>
            void addConfidant(npc.arcana, npc.nome)
              .then(put)
              .catch((e: Error) => setError(e.message))
          }
        >
          Adicionar aos Confidentes
        </Button>
        {error && <span className="form-error">{error}</span>}
      </div>
    );
  }

  const shown = draft !== null ? (parseRank(draft) ?? row.rank) : row.rank;

  function save() {
    if (draft === null || !row) return;
    const r = parseRank(draft);
    if (r === undefined || r === row.rank) {
      setDraft(null);
      return;
    }
    put({ ...row, rank: r, updated_at: new Date().toISOString() });
    setDraft(null);
    updateConfidant(row.id, { rank: r })
      .then(() => setError(null))
      .catch((e: Error) => {
        put(row);
        setError(e.message);
      });
  }

  return (
    <div className="npc-bond">
      <div className="npc-bond-meter">
        <Meter label={`Vínculo · ${arcana}`} value={shown} max={RANK_MAX} tone="glow" compact />
      </div>
      <input
        className="vg-input vg-input-num input-xs"
        inputMode="numeric"
        aria-label="Vínculo com o grupo"
        value={draft ?? String(row.rank)}
        onFocus={() => setDraft(String(row.rank))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      <Tip label="Ajuda: vínculo do confidente">
        O mesmo vínculo da página Confidentes: um número só para o grupo todo.
      </Tip>
      <Link to="/mestre/confidentes" className="small">
        Confidentes
      </Link>
      {error && <span className="form-error">{error}</span>}
    </div>
  );
}
