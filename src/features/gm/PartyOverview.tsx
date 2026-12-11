import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { PageSkeleton } from '../../app/Shell';
import { rollTitle } from '../../rules/dice';
import { Card, EmptyState, Icon, Meter } from '../../ui';
import { longDate, periodLabel } from '../calendar/calendar';
import { useCalendar } from '../calendar/calendarContext';
import { useDice } from '../dice/diceContext';
import { describePath, useOnline } from '../../app/presence';
import { useGameLists } from '../campaign/gameListsContext';
import { derive } from '../sheet/derived';
import { ElementIcon } from '../sheet/ElementIcon';
import { TYPE_ICONS } from '../sheet/elements';
import { useSheetImageUrl } from '../sheet/images';
import { normalizeSheet } from '../sheet/schema';
import { useParty, type PartyProfile, type PartyRow } from './useParty';
import '../sheet/sheet.css';
import './party.css';

/** GM home: one live card per character, the table's latest rolls, shortcuts for the session. */
export function PartyOverview() {
  const { rows, profiles, error } = useParty();
  const online = useOnline();
  const { state: cal } = useCalendar();
  const { rolls } = useDice();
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
        <PageSkeleton />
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
      {rolls.length > 0 && (
        <Card title="Últimas rolagens" className="party-rolls">
          <ul className="party-roll-list">
            {rolls.slice(0, 6).map((r) => (
              <li key={r.id}>
                <span className="body-strong">{r.character_name || r.who}</span>
                <span className="small sheet-muted">{rollTitle(r)}</span>
                <span className="party-roll-total">{r.total}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function PartyCard({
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
  const sheet = normalizeSheet(row.data);
  const d = derive(sheet, statuses);
  const v = sheet.ficha.vitais;
  const portrait = useSheetImageUrl(sheet.ficha.identidade.retrato);
  const persona = d.activePersonaIndex !== null ? sheet.personas[d.activePersonaIndex] : undefined;
  const pv = v.pvAtual ?? d.pvMax;
  const en = v.energiaAtual ?? d.energiaMax;
  const activeBuffs = sheet.ficha.buffs.filter((b) => b.ativo && b.valor);
  const name = sheet.ficha.identidade.personagem || row.name;
  return (
    <article
      className={`vg-card vg-appear party-card ${d.inDeathsDoor ? 'is-danger' : ''}`}
      style={{ '--i': index } as CSSProperties}
      aria-label={name}
    >
      {/* The whole card opens the sheet; the links inside sit above this one. */}
      <Link to={`/ficha/${row.id}/ficha`} className="party-open" aria-label={name} />
      <span
        className={`party-presence ${onlinePath ? 'is-on' : ''}`}
        title={onlinePath ? 'online' : 'offline'}
        aria-hidden="true"
      />
      <div className="party-head">
        <div className="party-portrait">
          {portrait ? <img src={portrait} alt="" /> : <span>{name.slice(0, 1)}</span>}
        </div>
        <div className="party-id">
          <p className="eyebrow party-role">
            {sheet.ficha.identidade.classe || 'Sem classe'} · Nv. {d.level}
          </p>
          <h2 className="party-name">{name}</h2>
          <p className="small party-owner">
            {owner?.display_name || owner?.username || 'Jogador'}
            {onlinePath ? ` · em ${describePath(onlinePath)}` : ' · offline'}
          </p>
        </div>
      </div>
      <Meter label="PV" value={pv} max={d.pvMax} compact />
      <Meter label="Energia" value={en} max={d.energiaMax} tone="tide" compact />
      {d.inDeathsDoor && (
        <p className="small is-blood party-line">
          Portas da Morte · marcadores {v.marcadores.filter(Boolean).length}/3
        </p>
      )}
      <p className="small party-line">
        <span className="sheet-muted">Persona </span>
        {persona ? (
          <>
            {persona.nome || 'Sem nome'}{' '}
            <span className="type-list inline">
              {persona.tipos.map((t) => (
                <ElementIcon key={t} icon={TYPE_ICONS[t]} label={t} />
              ))}
            </span>
          </>
        ) : (
          '—'
        )}
      </p>
      {(d.statuses.length > 0 || activeBuffs.length > 0) && (
        <p className="small party-effects">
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
      )}
      <div className="party-foot">
        <Link to={`/mestre/historico/${row.id}`} className="party-history">
          Histórico
        </Link>
        <span className="small sheet-muted">
          editado{' '}
          {new Date(row.updated_at).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      </div>
    </article>
  );
}
