import { Link } from 'react-router';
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

/** GM home: one live card per character. */
export function PartyOverview() {
  const { rows, profiles, error } = useParty();
  const online = useOnline();

  return (
    <>
      <header>
        <h1 className="page-title">Grupo</h1>
        <p className="hint">Atualiza ao vivo. Clique num personagem para abrir a ficha.</p>
      </header>
      {error && <p className="form-error">{error}</p>}
      {!rows ? (
        <p className="hint">Carregando…</p>
      ) : rows.length === 0 ? (
        <section className="card">
          <p className="hint">
            Nenhuma ficha ainda. Crie contas em Jogadores; cada uma já vem com uma ficha.
          </p>
        </section>
      ) : (
        <div className="party-grid">
          {rows.map((r) => (
            <PartyCard
              key={r.id}
              row={r}
              owner={profiles[r.owner_id]}
              onlinePath={online[r.owner_id]?.path}
            />
          ))}
        </div>
      )}
    </>
  );
}

function Bar({
  label,
  value,
  max,
  kind,
}: {
  label: string;
  value: number;
  max: number;
  kind: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="bar-row">
      <span className="bar-label">{label}</span>
      <div
        className={`bar bar-${kind}`}
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div className="bar-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="bar-value">
        {value}/{max}
      </span>
    </div>
  );
}

function PartyCard({
  row,
  owner,
  onlinePath,
}: {
  row: PartyRow;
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
  const activeBuffs = sheet.ficha.buffs.filter((b) => b.ativo);
  const name = sheet.ficha.identidade.personagem || row.name;

  return (
    <article className={`card party-card ${d.inDeathsDoor ? 'is-danger' : ''}`} aria-label={name}>
      <div className="party-head">
        <div className="party-portrait">
          {portrait ? <img src={portrait} alt="" /> : <span>?</span>}
        </div>
        <div className="party-id">
          <Link to={`/ficha/${row.id}/ficha`} className="party-name">
            {name}
          </Link>
          <div className="hint">
            {sheet.ficha.identidade.classe || 'Classe —'} · Nv. {d.level}
          </div>
          <div className="party-owner">
            <span className={`online-dot ${onlinePath ? 'on' : ''}`} aria-hidden />
            {owner?.display_name || owner?.username || 'Jogador'}
            <span className="hint">
              {onlinePath ? ` · em ${describePath(onlinePath)}` : ' · offline'}
            </span>
          </div>
        </div>
      </div>

      <Bar label="PV" value={pv} max={d.pvMax} kind="pv" />
      <Bar label="Energia" value={en} max={d.energiaMax} kind="en" />
      {d.inDeathsDoor && (
        <p className="danger-text party-line">
          Portas da Morte — marcadores: {v.marcadores.filter(Boolean).length}/3
        </p>
      )}

      <div className="party-line">
        <span className="label">Persona</span>{' '}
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
      </div>

      {(d.statuses.length > 0 || activeBuffs.length > 0) && (
        <div className="chips">
          {d.statuses.map((s) => (
            <span key={s.id} className="chip chip-status">
              {s.def.nome}
            </span>
          ))}
          {activeBuffs.map((b) => (
            <span key={b.id} className={`chip ${(b.valor ?? 0) < 0 ? 'chip-debuff' : 'chip-buff'}`}>
              {b.nome || b.alvo} {(b.valor ?? 0) > 0 ? '+' : ''}
              {b.valor}
            </span>
          ))}
        </div>
      )}

      <div className="party-foot">
        <Link to={`/mestre/historico/${row.id}`}>Histórico</Link>
        <span className="hint">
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
