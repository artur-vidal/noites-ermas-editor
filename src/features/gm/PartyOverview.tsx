import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { rollTitle } from '../../rules/dice';
import { Card, EmptyState, Icon, Loading, Meter, SkeletonCards, Squiggle } from '../../ui';
import { supabase } from '../../lib/supabase';
import { blockOf, longDate, periodLabel } from '../calendar/calendar';
import { useCalendar } from '../calendar/calendarContext';
import { useDice } from '../dice/diceContext';
import { describePath, useOnline } from '../../app/presence';
import { useGameLists } from '../campaign/gameListsContext';
import { markersLeft } from '../combat/combat';
import { derive } from '../sheet/derived';
import { normalizeSheet } from '../sheet/schema';
import { useParty, type PartyProfile, type PartyRow } from './useParty';
import '../sheet/sheet.css';
import './party.css';

const shortWeekday = (iso: string) => longDate(iso).split(',')[0] ?? '';

/** GM home: one live card per character, the table's latest rolls, shortcuts for the session. */
export function PartyOverview() {
  const { rows, profiles, error } = useParty();
  const online = useOnline();
  const { state: cal } = useCalendar();
  return (
    <>
      <header className="page-head">
        <div>
          {cal?.hoje && (
            <p className="eyebrow page-eyebrow">
              {longDate(cal.hoje)} · {periodLabel(cal.periodo)}
            </p>
          )}
          <h1 className="page-title">Grupo</h1>
        </div>
        <div className="page-actions">
          <Link to="/mestre/combate" className="vg-btn vg-btn-secondary vg-btn-md">
            <Icon name="combat" size={18} />
            <span className="vg-btn-label">Iniciar combate</span>
          </Link>
          <Link to="/mestre/acoes" className="vg-btn vg-btn-primary vg-btn-md">
            <Icon name="sun" size={18} />
            <span className="vg-btn-label">Novo dia</span>
          </Link>
        </div>
      </header>
      {error && <p className="form-error">{error}</p>}
      {!rows ? (
        <Loading>
          <SkeletonCards count={3} />
        </Loading>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon="players" title="Nenhuma ficha ainda.">
            Crie contas em Jogadores; cada uma já vem com uma ficha.
          </EmptyState>
        </Card>
      ) : (
        <div className="party-grid">
          {rows.map((r, i) => (
            <PartyCard
              key={r.id}
              row={r}
              index={i}
              owner={profiles[r.owner_id]}
              onlinePath={online[r.owner_id]?.path}
            />
          ))}
        </div>
      )}
      <div className="party-below">
        <TodayNotes />
        <RecentRolls />
      </div>
    </>
  );
}

/** Own component: a roll re-renders only this list, not the party cards. */
function RecentRolls() {
  const { rolls, loadLog } = useDice();
  useEffect(loadLog, [loadLog]);
  return (
    <Card title="Últimas rolagens" className="party-rolls">
      {rolls.length === 0 ? (
        <p className="small sheet-muted">Ninguém rolou ainda.</p>
      ) : (
        <ul className="party-roll-list">
          {rolls.slice(0, 6).map((r) => (
            <li key={r.id}>
              <span className="body-strong">{r.character_name || r.who}</span>
              <span className="data party-roll-what">{rollTitle(r)}</span>
              <span className="party-roll-total">{r.total}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Re-renders only when its row, owner or presence changes (not on rolls or calendar). */
const PartyCard = memo(function PartyCard({
  row,
  index,
  owner,
  onlinePath,
}: {
  row: PartyRow;
  index: number;
  owner: PartyProfile | undefined;
  onlinePath: string | undefined;
}) {
  const { statuses } = useGameLists();
  const sheet = useMemo(() => normalizeSheet(row.data), [row.data]);
  const d = useMemo(() => derive(sheet, statuses), [sheet, statuses]);
  const v = sheet.ficha.vitais;
  const pv = v.pvAtual ?? d.pvMax;
  const en = v.energiaAtual ?? d.energiaMax;
  const activeBuffs = sheet.ficha.buffs.filter((b) => b.ativo && b.valor);
  const name = sheet.ficha.identidade.personagem || row.name;
  const presence = onlinePath ? `Online, em ${describePath(onlinePath)}` : 'Offline';
  const player = owner?.display_name || owner?.username || 'Jogador';
  return (
    <article
      className={`vg-card vg-appear party-card ${d.inDeathsDoor ? 'is-danger' : ''}`}
      style={{ '--i': index } as CSSProperties}
      aria-label={name}
    >
      {/* The whole card opens the sheet. */}
      <Link to={`/ficha/${row.id}/ficha`} className="party-open" aria-label={name} />
      <span
        className={`party-presence ${onlinePath ? 'is-on' : ''}`}
        title={`${player} · ${presence}`}
      >
        <span className="sr-only">
          {player} · {presence}
        </span>
      </span>
      <header className="vg-card-head">
        <div className="vg-card-titles">
          <p className="vg-card-eyebrow">
            {sheet.ficha.identidade.classe || 'Sem classe'} · Nv {d.level}
          </p>
          <h2 className="vg-card-title">
            <span>{name}</span>
            <Squiggle />
          </h2>
        </div>
      </header>
      <div className="party-body">
        <Meter label="PV" value={pv} max={d.pvMax} compact />
        <Meter label="Energia" value={en} max={d.energiaMax} tone="tide" compact />
        <p className="small party-effects">
          {d.inDeathsDoor && (
            <span className="is-blood">Portas da Morte · {markersLeft(v.marcadores)}/3</span>
          )}
          {d.statuses.map((s) => (
            <span key={s.id} className="is-blood">
              {s.def.nome}
            </span>
          ))}
          {activeBuffs.map((b) => (
            <span key={b.id} className={(b.valor ?? 0) < 0 ? 'is-blood' : 'is-glow'}>
              {b.nome || b.alvo} {(b.valor ?? 0) > 0 ? '+' : ''}
              {b.valor}
            </span>
          ))}
        </p>
      </div>
    </article>
  );
});

/** Today's GM notes from the calendar (the whole day and the current part of it). */
function TodayNotes() {
  const { state } = useCalendar();
  const [texts, setTexts] = useState<Record<string, string> | null>(null);
  const day = state?.hoje ?? null;
  useEffect(() => {
    if (!day || !supabase) return;
    let cancelled = false;
    void supabase
      .from('calendar_notes')
      .select('periodo, texto')
      .eq('dia', day)
      .then(({ data }) => {
        if (cancelled) return;
        setTexts(
          Object.fromEntries(
            ((data ?? []) as { periodo: string; texto: string }[]).map((r) => [r.periodo, r.texto]),
          ),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [day]);
  const block = state ? blockOf(state.periodo) : null;
  const lines = [texts?.dia, block ? texts?.[block] : undefined].filter((t): t is string => !!t);
  return (
    <Card
      tone="sunken"
      title="Notas do mestre"
      eyebrow={
        state?.hoje ? `${shortWeekday(state.hoje)} · ${periodLabel(state.periodo)}` : undefined
      }
      className="party-notes"
    >
      {lines.length === 0 ? (
        <p className="small sheet-muted">Nada anotado para agora.</p>
      ) : (
        lines.map((t, i) => (
          <p key={i} className="party-note-text">
            {t}
          </p>
        ))
      )}
      <Link to="/calendario" className="small">
        Anotar no calendário
      </Link>
    </Card>
  );
}
