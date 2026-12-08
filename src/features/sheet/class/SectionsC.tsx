import { SABRE_TIPOS, sabreDano } from '../../../rules/classes';
import { useDerived, useSheetActions, useSheetSnapshot } from '../context';
import { TextField } from '../fields';
import { ElementIcon } from '../ElementIcon';
import { RESISTANCE_ICONS } from '../elements';
import { emptyPersona, RESISTANCE_KEYS } from '../schema';
import { ClassEntryList } from './ClassCards';

/** Carta Q: one Sub Persona (not the Initial) lends its Natural Ability plus spells or affinities. */
export function SubPersonaSection() {
  const { sheet } = useSheetSnapshot();
  const { set } = useSheetActions();
  const cs = sheet.ficha.classe;
  const base = ['ficha', 'classe'];
  const sub = cs.subPersona !== null ? sheet.personas[cs.subPersona] : undefined;
  const initial = sheet.personas[0];

  function toggleSpell(name: string) {
    const has = cs.subMagias.includes(name);
    if (!has && cs.subMagias.length >= 4) return;
    set(
      [...base, 'subMagias'],
      has ? cs.subMagias.filter((m) => m !== name) : [...cs.subMagias, name],
    );
  }
  function toggleAffinity(key: string) {
    const next = { ...cs.subAfinidades };
    if (key in next) delete next[key];
    else if (Object.keys(next).length < 3 && sub)
      next[key] = sub.resistencias[key as keyof typeof sub.resistencias] ?? '';
    set([...base, 'subAfinidades'], next);
  }

  return (
    <section className="card">
      <div>
        <h2 className="card-title">Sub Persona</h2>
        <p className="hint">
          Carta Q não troca de Persona ativa: equipa uma Sub Persona do estoque (ação Padrão ou 1×
          por Cena) e usa a Habilidade Natural dela mais um benefício: até 4 magias dela no deck da
          Inicial, ou até 3 Afinidades dela.
        </p>
      </div>
      <div className="row-wrap">
        <div style={{ flex: '1 1 200px' }}>
          <label className="label" htmlFor="sub-persona">
            Sub Persona
          </label>
          <select
            id="sub-persona"
            className="input"
            value={cs.subPersona ?? ''}
            onChange={(e) => {
              set([...base, 'subPersona'], e.target.value === '' ? null : Number(e.target.value));
              set([...base, 'subMagias'], []);
              set([...base, 'subAfinidades'], {});
            }}
          >
            <option value="">Nenhuma</option>
            {sheet.personas.map((p, i) =>
              i === 0 ? null : (
                <option key={i} value={i}>
                  {p.nome || `Persona ${i + 1}`}
                </option>
              ),
            )}
          </select>
        </div>
        <div style={{ flex: '1 1 200px' }}>
          <label className="label" htmlFor="sub-beneficio">
            Benefício
          </label>
          <select
            id="sub-beneficio"
            className="input"
            value={cs.subBeneficio}
            onChange={(e) => set([...base, 'subBeneficio'], e.target.value)}
          >
            <option value="">—</option>
            <option value="magias">Até 4 magias</option>
            <option value="afinidades">Até 3 Afinidades</option>
          </select>
        </div>
      </div>
      {sub && (
        <>
          <p className="hint">Habilidade Natural emprestada: {sub.habilidadeNatural || '—'}</p>
          {cs.subBeneficio === 'magias' && (
            <div className="chips" aria-label="Magias da Sub Persona">
              {sub.magias
                .filter((m) => m.nome)
                .map((m) => (
                  <button
                    key={m.nome}
                    type="button"
                    className={`chip ${cs.subMagias.includes(m.nome) ? 'on' : ''}`}
                    aria-pressed={cs.subMagias.includes(m.nome)}
                    onClick={() => toggleSpell(m.nome)}
                  >
                    {m.nome}
                  </button>
                ))}
            </div>
          )}
          {cs.subBeneficio === 'afinidades' && (
            <div className="res-grid" aria-label="Afinidades da Sub Persona">
              {RESISTANCE_KEYS.map(({ key, label }) => {
                const value = sub.resistencias[key];
                if (!value) return null;
                const on = key in cs.subAfinidades;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`res res-${value} chip-res ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    onClick={() => toggleAffinity(key)}
                  >
                    <ElementIcon icon={RESISTANCE_ICONS[key]} label={label} />
                    <strong>{value}</strong>
                  </button>
                );
              })}
            </div>
          )}
          {cs.subBeneficio === 'afinidades' && initial && (
            <p className="hint">
              As Afinidades escolhidas substituem as da Persona Inicial no resumo da Persona ativa.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Desconvidado: two independent Initial Personas sharing the Arcana. */
export function DesconvidadoSection() {
  const { sheet } = useSheetSnapshot();
  const { set } = useSheetActions();
  const initials = sheet.personas.map((p, i) => ({ p, i })).filter(({ p }) => p.inicial);
  const active = sheet.ficha.personaAtiva;

  function setupInitials() {
    const next = [...sheet.personas];
    if (next.length === 0) next.push(emptyPersona());
    next[0] = { ...next[0]!, inicial: true, pm: next[0]!.pm ?? 4 };
    const second = next.findIndex((p, i) => i > 0 && p.inicial);
    if (second < 0)
      next.splice(1, 0, { ...emptyPersona(), inicial: true, pm: 4, arcana: next[0]!.arcana });
    set(['personas'], next);
  }

  return (
    <section className="card">
      <div>
        <h2 className="card-title">Baile de Máscaras</h2>
        <p className="hint">
          Duas Personas Iniciais independentes (até 2 Tipos e 4 PM cada, mesma Arcana). Cada nível
          de personagem dá 1 nível a cada Inicial. Trocar entre elas é uma ação Rápida.
        </p>
      </div>
      {initials.length < 2 ? (
        <button type="button" className="btn" onClick={setupInitials}>
          Criar as duas Personas Iniciais
        </button>
      ) : (
        <div className="row-wrap" role="group" aria-label="Trocar Persona Inicial ativa">
          {initials.map(({ p, i }) => (
            <button
              key={i}
              type="button"
              className={`slot ${active === i ? 'on' : ''}`}
              style={{ flex: '1 1 200px' }}
              aria-pressed={active === i}
              onClick={() => set(['ficha', 'personaAtiva'], i)}
            >
              <span className="slot-name">
                {p.nome || `Inicial ${i + 1}`}
                {active === i && <span className="badge">Ativa</span>}
              </span>
              <span className="slot-meta">
                {p.tipos.join(', ') || 'sem Tipos'} · Nv. {p.nivel ?? '—'}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Devil Summoner: COMP and Tyrant shards (each takes 2 stock slots). */
export function DevilSummonerSection() {
  const { sheet } = useSheetSnapshot();
  const d = useDerived();
  const cs = sheet.ficha.classe;
  const used = sheet.personas.length + cs.shards.length * 2;
  const max = d.classe.maxPersonas ?? 0;
  return (
    <section className="card">
      <div>
        <h2 className="card-title">COMP e estoque</h2>
        <p className="hint">
          Estoque de Demônios: 3 + 1 por melhoria permanente de Habilidade de Combate. Os Demônios
          são as Personas da aba Persona; cada Shard de Tirano ocupa 2 espaços.
        </p>
      </div>
      <p>
        Estoque: <strong className={used > max ? 'danger-text' : ''}>{used}</strong> / {max}
      </p>
      <TextField
        path={['ficha', 'classe', 'comp']}
        label="COMP (forma e categoria)"
        placeholder="ex.: Terminal de Mão — GUMP"
      />
      <h3 className="sub">Shards de Tiranos</h3>
      <ClassEntryList
        path={['ficha', 'classe', 'shards']}
        items={cs.shards}
        nomeLabel="Shard de"
        addLabel="Adicionar Shard"
      />
    </section>
  );
}

/** Atendente: Compendium pages from fallen Users (Última Página). */
export function AtendenteSection() {
  const { sheet } = useSheetSnapshot();
  return (
    <section className="card">
      <div>
        <h2 className="card-title">Compêndio — Última Página</h2>
        <p className="hint">
          Páginas com as Personas de Usuários que partiram. Como ação Rápida, troque de página e use
          o deck dela (só em combate; não melhora nem troca por PM).
        </p>
      </div>
      <ClassEntryList
        path={['ficha', 'classe', 'paginas']}
        items={sheet.ficha.classe.paginas}
        nomeLabel="Persona"
        addLabel="Adicionar página"
      />
    </section>
  );
}

/** Nahobino: Sabre da Calamidade and Shadow essences. */
export function NahobinoSection() {
  const { sheet } = useSheetSnapshot();
  const { set } = useSheetActions();
  const d = useDerived();
  const cs = sheet.ficha.classe;
  const hab = Math.max(d.attr.FOR.total, d.attr.MAG.total);
  const own = new Set(sheet.personas.flatMap((p) => p.tipos));
  const tipos = SABRE_TIPOS.filter((t) => t === 'Físico' || own.has(t));
  const spells = sheet.personas.reduce((a, p) => a + p.magias.length, 0);

  return (
    <>
      <section className="card">
        <div>
          <h2 className="card-title">Sabre da Calamidade</h2>
          <p className="hint">
            Lâmina de energia (Alcance 1). Dano HABd6 Físico ou de um Tipo elemental seu; a partir
            do Nv. 5 soma HAB ao dano. HAB = maior entre FOR e MAG.
          </p>
        </div>
        <div className="row-wrap">
          <div style={{ flex: '1 1 180px' }}>
            <label className="label" htmlFor="sabre-tipo">
              Tipo do dano
            </label>
            <select
              id="sabre-tipo"
              className="input"
              value={cs.sabreTipo}
              onChange={(e) => set(['ficha', 'classe', 'sabreTipo'], e.target.value)}
            >
              <option value="">Físico</option>
              {tipos
                .filter((t) => t !== 'Físico')
                .map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
            </select>
          </div>
          <p>
            Dano: <strong>{sabreDano(hab, d.level)}</strong> {cs.sabreTipo || 'Físico'}
          </p>
        </div>
        <p className="hint">Magias: {spells} / 24 (Proficiência Divina).</p>
      </section>
      <section className="card">
        <div>
          <h2 className="card-title">Essências (Apoteose)</h2>
          <p className="hint">
            Ganhas em negociações com recompensa de Persona/Carta. Fora de combate: troque suas
            interações elementais pelas da Sombra, ou gaste os PM dela em magias dos Tipos dela.
          </p>
        </div>
        <ClassEntryList
          path={['ficha', 'classe', 'essencias']}
          items={cs.essencias}
          nomeLabel="Essência de"
          valorLabel="PM"
          usadaLabel="Usada"
          addLabel="Adicionar Essência"
        />
      </section>
    </>
  );
}
