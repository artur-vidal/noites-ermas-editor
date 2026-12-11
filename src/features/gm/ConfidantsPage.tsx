import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  Button,
  Card,
  EmptyState,
  Loading,
  Meter,
  Skeleton,
  SkeletonRows,
  Tabs,
  Tip,
  useConfirm,
} from '../../ui';
import {
  addConfidant,
  freeArcana,
  RANK_MAX,
  removeConfidant,
  updateConfidant,
  useConfidants,
  type Confidant,
  type ConfidantChanges,
} from '../campaign/confidants';
import { ARCANAS } from '../sheet/schema';
import { supabase } from '../../lib/supabase';
import { useParty } from './useParty';
import '../sheet/sheet.css';

const SAVE_DELAY_MS = 500;

/** Confidant NPCs of the codex, by Arcana: a new row starts with that name. */
function useCodexConfidants(): Map<number, string> {
  const [byArcana, setByArcana] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from('npcs')
      .select('nome, arcana')
      .eq('confidente', true)
      .then(({ data }) => {
        if (cancelled || !data) return;
        setByArcana(new Map(data.map((n) => [n.arcana as number, n.nome as string])));
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return byArcana;
}

/** GM page: each character's confidants, one tab per character. */
export function ConfidantsPage() {
  const { rows: characters, error: partyError } = useParty();
  const { confidants, error, put, drop } = useConfidants();
  const codex = useCodexConfidants();
  const [picked, setPicked] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const current = characters?.find((c) => c.id === picked)?.id ?? characters?.[0]?.id ?? null;
  const rows = current && confidants ? confidants.filter((c) => c.character_id === current) : [];
  const next = current && confidants ? freeArcana(confidants, current) : null;

  async function add() {
    if (!current || next === null) return;
    setFailed(null);
    try {
      put(await addConfidant(current, next, codex.get(next) ?? ''));
    } catch (e) {
      setFailed((e as Error).message);
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Vínculos de cada personagem</p>
          <h1 className="page-title page-title-tip">
            Confidentes
            <Tip label="Ajuda: sobre esta página">
              Cada personagem tem os seus confidentes, um por arcano. Os jogadores veem os do
              próprio personagem em Vínculos.
            </Tip>
          </h1>
        </div>
        <div className="page-actions">
          <Button
            variant="secondary"
            icon="plus"
            disabled={!current || !confidants || next === null}
            onClick={() => void add()}
          >
            Adicionar confidente
          </Button>
        </div>
      </header>
      {(error || partyError || failed) && (
        <p className="form-error" role="alert">
          {failed ?? error ?? partyError}
        </p>
      )}
      {!characters || !confidants ? (
        <Loading>
          <div className="vg-sk-tabs">
            {[120, 120, 120].map((w, i) => (
              <Skeleton key={i} width={w} height={34} />
            ))}
          </div>
          <SkeletonRows rows={4} trail lines={1} />
        </Loading>
      ) : characters.length === 0 ? (
        <EmptyState icon="confidants" title="Nenhuma ficha ainda." />
      ) : (
        <div>
          <Tabs
            items={characters.map((c) => ({ id: c.id, label: c.name || 'Sem nome' }))}
            value={current ?? ''}
            onChange={setPicked}
            label="Personagens"
          >
            <Card className="cf-panel">
              {rows.length === 0 ? (
                <EmptyState icon="confidants" title="Nenhum confidente ainda.">
                  Use “Adicionar confidente” para criar o primeiro vínculo.
                </EmptyState>
              ) : (
                <div className="cf-rows">
                  <div className="cf-row cf-row-head">
                    <span>arcano</span>
                    <span>confidente</span>
                    <span className="cf-head-tip">
                      vínculo
                      <Tip label="Ajuda: vínculo">
                        De 0 a 100. Passando de 50 a relação já é próxima e a régua brilha mais.
                      </Tip>
                    </span>
                    <span />
                  </div>
                  {rows.map((row) => (
                    <ConfidantRow
                      key={row.id}
                      row={row}
                      taken={rows.filter((r) => r.id !== row.id).map((r) => r.arcana)}
                      codex={codex}
                      onRemoved={() => drop(row.id)}
                      onSaved={put}
                    />
                  ))}
                </div>
              )}
            </Card>
          </Tabs>
        </div>
      )}
    </>
  );
}

function parseRank(text: string): number | undefined {
  const t = text.trim();
  if (t === '') return 0;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= RANK_MAX ? n : undefined;
}

/** One editable confidant, with a local draft saved shortly after typing stops (or on blur). */
function ConfidantRow({
  row,
  taken,
  codex,
  onRemoved,
  onSaved,
}: {
  row: Confidant;
  taken: number[];
  codex: Map<number, string>;
  onRemoved: () => void;
  onSaved: (row: Confidant) => void;
}) {
  const confirm = useConfirm();
  const [nome, setNome] = useState<string | null>(null);
  const [rank, setRank] = useState<string | null>(null);
  const [focused, setFocused] = useState<'nome' | 'rank' | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Changes not sent yet. Name and rank edits are merged so one never cancels the other.
  const pending = useRef<ConfidantChanges>({});
  const id = row.id;
  const arcanaName = (ARCANAS[row.arcana] ?? '').split(' · ')[1] ?? '';

  const flush = useCallback(() => {
    timer.current = null;
    const changes = pending.current;
    pending.current = {};
    if (Object.keys(changes).length === 0) return;
    updateConfidant(id, changes)
      .then(() => setFailed(null))
      .catch((e: Error) => {
        setFailed(e.message);
        setNome(null);
        setRank(null);
      });
  }, [id]);

  // Send whatever is left when the row unmounts (e.g. switching characters).
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      flush();
    },
    [flush],
  );

  function save(changes: ConfidantChanges, delay = SAVE_DELAY_MS) {
    pending.current = { ...pending.current, ...changes };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  }

  // Optimistic: after leaving a field its draft stays until the server has the same value.
  if (focused !== 'nome' && nome !== null && nome === row.nome) setNome(null);
  if (focused !== 'rank' && rank !== null && parseRank(rank) === row.rank) setRank(null);

  const shownRank = rank !== null ? (parseRank(rank) ?? row.rank) : row.rank;
  const shownName = nome ?? row.nome;

  return (
    <div className="cf-row">
      <select
        className="input"
        aria-label={`Arcano de ${shownName || 'confidente sem nome'}`}
        value={row.arcana}
        onChange={(e) => {
          const arcana = Number(e.target.value);
          const changes: ConfidantChanges = { arcana };
          if (!shownName.trim() && codex.has(arcana)) changes.nome = codex.get(arcana)!;
          onSaved({ ...row, ...changes, updated_at: new Date().toISOString() });
          updateConfidant(id, changes)
            .then(() => setFailed(null))
            .catch((err: Error) => {
              setFailed(err.message);
              onSaved(row);
            });
        }}
      >
        {ARCANAS.map((a, i) => (
          <option key={a} value={i} disabled={taken.includes(i)}>
            {a}
          </option>
        ))}
      </select>
      <div className="cf-name">
        <input
          className="input"
          aria-label={`Confidente de ${arcanaName}`}
          value={shownName}
          maxLength={80}
          placeholder="Nome"
          onFocus={() => {
            setFocused('nome');
            setNome(shownName);
          }}
          onChange={(e) => {
            setNome(e.target.value);
            save({ nome: e.target.value });
          }}
          onBlur={() => {
            setFocused(null);
            if (nome !== null && nome !== row.nome) save({ nome }, 0);
          }}
        />
        {codex.get(row.arcana) === shownName && shownName && (
          <Link to="/npcs" className="small">
            Ver no códex de NPCs
          </Link>
        )}
      </div>
      <div className="cf-bond-edit">
        <input
          className="input num input-sm"
          inputMode="numeric"
          aria-label={`Rank de ${arcanaName}`}
          value={rank ?? String(row.rank)}
          onFocus={() => {
            setFocused('rank');
            setRank(rank ?? String(row.rank));
          }}
          onChange={(e) => {
            setRank(e.target.value);
            const r = parseRank(e.target.value);
            if (r !== undefined) save({ rank: r });
          }}
          onBlur={() => {
            setFocused(null);
            // Invalid text (e.g. "abc") isn't saved: show the stored rank again.
            if (rank !== null && parseRank(rank) === undefined) setRank(null);
            else flush();
          }}
        />
        <Meter label="Vínculo" value={shownRank} max={RANK_MAX} tone="glow" compact />
      </div>
      <Button
        variant="ghost"
        size="sm"
        icon="trash"
        aria-label={`Remover vínculo de ${arcanaName}`}
        onClick={async () => {
          const ok = await confirm({
            title: `Remover ${shownName || 'este confidente'} (${arcanaName})?`,
            body: 'O vínculo e o rank somem desta ficha.',
            tone: 'danger',
            confirmLabel: 'Remover',
          });
          if (!ok) return;
          try {
            await removeConfidant(id);
            onRemoved();
          } catch (e) {
            setFailed((e as Error).message);
          }
        }}
      />
      {failed && <p className="field-error cf-error">{failed}</p>}
    </div>
  );
}
