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
  rankOf,
  removeConfidant,
  setBond,
  updateConfidant,
  useConfidants,
  type Bond,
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

/**
 * GM page: the party's confidants (one shared list) and each character's bond with them. The
 * tabs pick whose bond the rank column shows; names and Arcanas are the same for everyone.
 */
export function ConfidantsPage() {
  const { rows: characters, error: partyError } = useParty();
  const { confidants, bonds, error, putConfidant, dropConfidant, putBond, moveBonds } =
    useConfidants();
  const codex = useCodexConfidants();
  const [picked, setPicked] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const current = characters?.find((c) => c.id === picked)?.id ?? characters?.[0]?.id ?? null;
  const next = confidants ? freeArcana(confidants) : null;

  async function add() {
    if (next === null) return;
    setFailed(null);
    try {
      putConfidant(await addConfidant(next, codex.get(next) ?? ''));
    } catch (e) {
      setFailed((e as Error).message);
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Vínculos do grupo</p>
          <h1 className="page-title page-title-tip">
            Confidentes
            <Tip label="Ajuda: sobre esta página">
              Uma lista só para o grupo, um confidente por arcano. Cada personagem tem o próprio
              vínculo com cada um: escolha o personagem nas abas. Os jogadores veem a lista e os
              próprios vínculos em Vínculos.
            </Tip>
          </h1>
        </div>
        <div className="page-actions">
          <Button
            variant="secondary"
            icon="plus"
            disabled={!confidants || next === null}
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
      {!characters || !confidants || !bonds ? (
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
              {confidants.length === 0 ? (
                <EmptyState icon="confidants" title="Nenhum confidente ainda.">
                  Use “Adicionar confidente” para criar o primeiro.
                </EmptyState>
              ) : (
                <div className="cf-rows">
                  <div className="cf-row cf-row-head">
                    <span>arcano</span>
                    <span>confidente</span>
                    <span className="cf-head-tip">
                      vínculo
                      <Tip label="Ajuda: vínculo">
                        Deste personagem, de 0 a 100. Passando de 50 a relação já é próxima e a
                        régua brilha mais.
                      </Tip>
                    </span>
                    <span />
                  </div>
                  {current &&
                    confidants.map((row) => (
                      <ConfidantRow
                        key={`${row.id}:${current}`}
                        row={row}
                        characterId={current}
                        rank={rankOf(bonds, current, row.arcana)}
                        taken={confidants.filter((r) => r.id !== row.id).map((r) => r.arcana)}
                        codex={codex}
                        onRemoved={() => {
                          dropConfidant(row.id);
                          moveBonds(row.arcana, null);
                        }}
                        onSaved={(saved) => {
                          if (saved.arcana !== row.arcana) moveBonds(row.arcana, saved.arcana);
                          putConfidant(saved);
                        }}
                        onBond={putBond}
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

/**
 * One confidant: Arcana and name (shared) and the chosen character's rank, each with a local
 * draft saved shortly after typing stops (or on blur).
 */
function ConfidantRow({
  row,
  characterId,
  rank: storedRank,
  taken,
  codex,
  onRemoved,
  onSaved,
  onBond,
}: {
  row: Confidant;
  characterId: string;
  rank: number;
  taken: number[];
  codex: Map<number, string>;
  onRemoved: () => void;
  onSaved: (row: Confidant) => void;
  onBond: (bond: Bond) => void;
}) {
  const confirm = useConfirm();
  const [nome, setNome] = useState<string | null>(null);
  const [rank, setRank] = useState<string | null>(null);
  const [focused, setFocused] = useState<'nome' | 'rank' | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const nameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rankTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingName = useRef<string | null>(null);
  const pendingRank = useRef<number | null>(null);
  const id = row.id;
  const arcana = row.arcana;
  const arcanaName = (ARCANAS[row.arcana] ?? '').split(' · ')[1] ?? '';

  const flushName = useCallback(() => {
    nameTimer.current = null;
    const v = pendingName.current;
    pendingName.current = null;
    if (v === null) return;
    updateConfidant(id, { nome: v })
      .then(() => setFailed(null))
      .catch((e: Error) => {
        setFailed(e.message);
        setNome(null);
      });
  }, [id]);

  const flushRank = useCallback(() => {
    rankTimer.current = null;
    const v = pendingRank.current;
    pendingRank.current = null;
    if (v === null) return;
    setBond(characterId, arcana, v)
      .then((b) => {
        setFailed(null);
        onBond(b);
      })
      .catch((e: Error) => {
        setFailed(e.message);
        setRank(null);
      });
  }, [characterId, arcana, onBond]);

  // Send whatever is left when the row unmounts (e.g. switching characters).
  useEffect(
    () => () => {
      if (nameTimer.current) clearTimeout(nameTimer.current);
      if (rankTimer.current) clearTimeout(rankTimer.current);
      flushName();
      flushRank();
    },
    [flushName, flushRank],
  );

  function saveName(v: string, delay = SAVE_DELAY_MS) {
    pendingName.current = v;
    if (nameTimer.current) clearTimeout(nameTimer.current);
    nameTimer.current = setTimeout(flushName, delay);
  }
  function saveRank(v: number) {
    pendingRank.current = v;
    if (rankTimer.current) clearTimeout(rankTimer.current);
    rankTimer.current = setTimeout(flushRank, SAVE_DELAY_MS);
  }

  // Optimistic: after leaving a field its draft stays until the server has the same value.
  if (focused !== 'nome' && nome !== null && nome === row.nome) setNome(null);
  if (focused !== 'rank' && rank !== null && parseRank(rank) === storedRank) setRank(null);

  const shownRank = rank !== null ? (parseRank(rank) ?? storedRank) : storedRank;
  const shownName = nome ?? row.nome;

  return (
    <div className="cf-row">
      <select
        className="input"
        aria-label={`Arcano de ${shownName || 'confidente sem nome'}`}
        value={row.arcana}
        onChange={(e) => {
          const to = Number(e.target.value);
          const changes: ConfidantChanges = { arcana: to };
          if (!shownName.trim() && codex.has(to)) changes.nome = codex.get(to)!;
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
            saveName(e.target.value);
          }}
          onBlur={() => {
            setFocused(null);
            if (nome !== null && nome !== row.nome) saveName(nome, 0);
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
          value={rank ?? String(storedRank)}
          onFocus={() => {
            setFocused('rank');
            setRank(rank ?? String(storedRank));
          }}
          onChange={(e) => {
            setRank(e.target.value);
            const r = parseRank(e.target.value);
            if (r !== undefined) saveRank(r);
          }}
          onBlur={() => {
            setFocused(null);
            // Invalid text (e.g. "abc") isn't saved: show the stored rank again.
            if (rank !== null && parseRank(rank) === undefined) setRank(null);
            else flushRank();
          }}
        />
        <Meter label="Vínculo" value={shownRank} max={RANK_MAX} tone="glow" compact />
      </div>
      <Button
        variant="ghost"
        size="sm"
        icon="trash"
        aria-label={`Tirar ${arcanaName} da lista`}
        onClick={async () => {
          const ok = await confirm({
            title: `Remover ${shownName || 'este confidente'} (${arcanaName})?`,
            body: 'Ele sai da lista do grupo, e os vínculos de todos os personagens com ele somem.',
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
