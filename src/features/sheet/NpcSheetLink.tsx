import { useState } from 'react';
import { Link } from 'react-router';
import { Button, Icon, Meter, Tip } from '../../ui';
import { useNpcs, type Npc } from '../codex/codex';
import { addConfidant, RANK_MAX, updateConfidant, useConfidants } from '../campaign/confidants';
import { linkNpcSheet, useNpcSheets } from '../npcSheets/npcSheets';
import { useSheetSelect } from './context';
import { ARCANAS } from './schema';

/** The codex NPC this NPC sheet belongs to (header field). */
export function NpcSheetLink({ characterId }: { characterId: string }) {
  const stored = useSheetSelect((s) => s.row?.npc_id ?? null);
  const { npcs } = useNpcs();
  const { sheets, reload } = useNpcSheets();
  // Shown until the sheet's row (reloaded live after the change) has the new link.
  const [draft, setDraft] = useState<{ from: string | null; to: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (draft && draft.from !== stored) setDraft(null);
  const value = draft ? draft.to : stored;

  const taken = new Set(
    (sheets ?? []).filter((s) => s.id !== characterId && s.npc_id).map((s) => s.npc_id),
  );

  async function change(to: string | null) {
    setDraft({ from: stored, to });
    setError(null);
    try {
      await linkNpcSheet(characterId, to);
      void reload();
    } catch (e) {
      setDraft(null);
      setError((e as Error).message);
    }
  }

  return (
    <label className="vg-field sheet-field npc-link-field">
      <span className="vg-field-label">NPC da lista</span>
      <span className="vg-select">
        <select
          className="vg-input"
          value={value ?? ''}
          disabled={!npcs}
          onChange={(e) => void change(e.target.value || null)}
        >
          <option value="">Nenhum</option>
          {(npcs ?? []).map((n) => (
            <option key={n.id} value={n.id} disabled={taken.has(n.id)}>
              {n.nome}
              {taken.has(n.id) ? ' (já tem ficha)' : ''}
            </option>
          ))}
        </select>
        <Icon name="chevron-right" size={16} className="vg-select-caret" />
      </span>
      {error && <span className="form-error">{error}</span>}
    </label>
  );
}

/**
 * The linked NPC's bond with the party when it is a Confidant: the same rank the Confidentes
 * page edits (one number for the whole party).
 */
export function NpcBond() {
  const npcId = useSheetSelect((s) => s.row?.npc_id ?? null);
  const { npcs } = useNpcs();
  const npc = npcId ? npcs?.find((n) => n.id === npcId) : undefined;
  if (!npc || !npc.confidente || npc.arcana === null) return null;
  return <BondRow npc={npc as Npc & { arcana: number }} />;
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
