import { Button, Icon } from '../../../ui';
import {
  BERSERK_BONUSES,
  NAVI_SPELLS,
  naviPercepcao,
  naviSpellSlots,
  oraculo,
  REALIZACAO,
} from '../../../rules/classes';
import { useDerived, useSheetActions, useSheet } from '../context';
import { CheckboxField, NumberField, TextField } from '../fields';
import { COMBAT_ATTRS, SOCIAL_SKILLS, type BanqueteEntry } from '../schema';
import { Toggle } from '../../../ui/LocalFirstInputs';

/** Usuário Artificial: Berserk bonuses, each costing 10% of max PV (down to 50%). */
export function BerserkSection() {
  const sheet = useSheet();
  const { set } = useSheetActions();
  const d = useDerived();
  const active = sheet.ficha.classe.berserk;
  const path = ['ficha', 'classe', 'berserk'];
  const isOn = (key: string) => active.find((a) => a.key === key);

  function toggle(key: string, on: boolean) {
    if (on) set(path, [...active, { key, alvo: '' }]);
    else
      set(
        path,
        active.filter((a) => a.key !== key),
      );
  }
  function setAlvo(key: string, alvo: string) {
    set(
      path,
      active.map((a) => (a.key === key ? { ...a, alvo } : a)),
    );
  }

  return (
    <section className="card">
      <div>
        <h2 className="card-title">Berserk</h2>
        <p className="hint">
          Ação Rápida (1× por turno) ou 1× por Cena fora de combate. Cada bônus ativo reduz o PV
          máximo em 10% (não abaixo de 50%). Desativar recupera o PV máximo. Ativos:{' '}
          <strong>{active.length}</strong> (−{active.length * 10}% PV máx.).
        </p>
      </div>
      <ul className="uses-list">
        {BERSERK_BONUSES.map((b) => {
          const cur = isOn(b.key);
          const attrs = cur?.alvo.split(',') ?? [];
          return (
            <li key={b.key} className="use">
              <label className="check">
                <Toggle
                  checked={Boolean(cur)}
                  disabled={!cur && active.length >= 5}
                  onChecked={(v) => toggle(b.key, v)}
                />
                <span>{b.nome}</span>
              </label>
              {cur && b.key === 'combate' && (
                <div className="row-wrap">
                  {[0, 1].map((i) => (
                    <select
                      key={i}
                      className="input"
                      aria-label={`Berserk: habilidade ${i + 1}`}
                      value={attrs[i] ?? ''}
                      onChange={(e) => {
                        const next = [attrs[0] ?? '', attrs[1] ?? ''];
                        next[i] = e.target.value;
                        setAlvo(b.key, next.join(','));
                      }}
                      style={{ flex: '1 1 120px' }}
                    >
                      <option value="">Escolha…</option>
                      {COMBAT_ATTRS.map((a) => (
                        <option key={a.key} value={a.key}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  ))}
                </div>
              )}
              {cur && b.key === 'social' && (
                <select
                  className="input"
                  aria-label="Berserk: Habilidade Social"
                  value={cur.alvo}
                  onChange={(e) => setAlvo(b.key, e.target.value)}
                >
                  <option value="">Escolha…</option>
                  {SOCIAL_SKILLS.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
            </li>
          );
        })}
      </ul>
      <p className="hint">PV máximo agora: {d.pvMax}.</p>
    </section>
  );
}

/** Marebito: Banquete das Sombras (copied bonuses, limit = level) and Inibidores. */
export function BanqueteSection() {
  const sheet = useSheet();
  const { set } = useSheetActions();
  const d = useDerived();
  const list = sheet.ficha.classe.banquete;
  const path = ['ficha', 'classe', 'banquete'];

  function add() {
    const entry: BanqueteEntry = {
      id: crypto.randomUUID(),
      sombra: '',
      nivel: null,
      bonus: Object.fromEntries(COMBAT_ATTRS.map((a) => [a.key, null])) as BanqueteEntry['bonus'],
    };
    set(path, [...list, entry]);
  }

  return (
    <section className={`card ${d.classe.gula ? 'is-danger' : ''}`}>
      <div>
        <h2 className="card-title">Banquete das Sombras</h2>
        <p className="hint">
          Ao derrotar uma Sombra (não Tirano/Definitiva), copie os Bônus de Habilidade dela e some o
          nível dela ao contador. Limite: seu Nível. Fora de combate, esqueça um bônus por bloco de
          Tempo.
        </p>
      </div>
      <p>
        Contador: <strong>{d.classe.banqueteTotal}</strong> / {d.level}
        {d.classe.gula && <strong className="danger-text"> — Gula Cognitiva ativa</strong>}
      </p>
      <div className="stack">
        {list.map((b, i) => {
          const p = [...path, String(i)];
          return (
            <div key={b.id || i} className="banquete">
              <TextField path={[...p, 'sombra']} srLabel={`Sombra ${i + 1}`} placeholder="Sombra" />
              <NumberField
                path={[...p, 'nivel']}
                srLabel={`Nível da Sombra ${i + 1}`}
                placeholder="Nv."
                inputClassName="input-sm"
              />
              {COMBAT_ATTRS.map((a) => (
                <NumberField
                  key={a.key}
                  path={[...p, 'bonus', a.key]}
                  srLabel={`${a.label} da Sombra ${i + 1}`}
                  placeholder={a.key}
                  inputClassName="input-sm"
                />
              ))}
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                aria-label={`Esquecer bônus da Sombra ${i + 1}`}
                onClick={() =>
                  set(
                    path,
                    list.filter((_, j) => j !== i),
                  )
                }
              />
            </div>
          );
        })}
      </div>
      <button type="button" className="vg-btn vg-btn-secondary vg-btn-sm add-btn" onClick={add}>
        + Adicionar Sombra devorada
      </button>
      <CheckboxField path={['ficha', 'classe', 'inibidorHoje']} label="Tomei o Inibidor hoje" />
    </section>
  );
}

/** Mirage Master: Realização per social Tier and the Idolasphere contact. */
export function RealizacaoSection() {
  const d = useDerived();
  const maxTier = Math.max(...SOCIAL_SKILLS.map((s) => d.social[s.key].tier));
  return (
    <section className="card">
      <div>
        <h2 className="card-title">Realização</h2>
        <p className="hint">
          Na primeira vez que alcança um novo Tier Social, ganha o benefício do Tier. Marque quantas
          vezes já pegou cada um. Seu maior Tier hoje: {maxTier}.
        </p>
      </div>
      <table className="table">
        <tbody>
          {REALIZACAO.map((r) => (
            <tr key={r.tier} className={r.tier > maxTier ? 'is-locked' : ''}>
              <th scope="row" className="arcana-cell">
                Tier {r.tier}
              </th>
              <td>{r.nome}</td>
              <td className="cell-num">
                <NumberField
                  path={['ficha', 'classe', 'realizacao', String(r.tier)]}
                  srLabel={`Vezes: Tier ${r.tier}`}
                  placeholder={r.vezes === null ? '∞' : `/${r.vezes}`}
                  inputClassName="input-sm"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <TextField
        path={['ficha', 'classe', 'contato']}
        label="Contato (Rede Idolasphere)"
        placeholder="Sombra e favor guardado"
      />
    </section>
  );
}

/** Navi: Percepção (free, grows), Navi spells by Persona level, and the Oráculo roller. */
export function NaviSection() {
  const sheet = useSheet();
  const { set } = useSheetActions();
  const persona = sheet.personas[0];
  const plv = persona?.nivel ?? 1;
  const chosen = sheet.ficha.classe.naviMagias;
  const slots = naviSpellSlots(plv);
  const roll = sheet.ficha.classe.oraculo;
  const result = roll === null ? null : oraculo(roll, plv);

  function setSlot(i: number, name: string) {
    const next = [...chosen];
    next[i] = name;
    set(['ficha', 'classe', 'naviMagias'], next.filter(Boolean));
  }

  return (
    <section className="card">
      <div>
        <h2 className="card-title">Navi</h2>
        <p className="hint">
          Pulso do Metaverso: <strong>{naviPercepcao(plv)}</strong> (grátis, fora do limite do deck;
          melhora com o nível da Persona: 5, 10, 15).
        </p>
      </div>
      <h3 className="sub">Legado da Assistente</h3>
      <p className="hint">
        Uma magia Navi na criação e mais uma nos níveis 5, 10, 15 e 20 da Persona. Liberadas:{' '}
        {slots}.
      </p>
      <div className="stack">
        {Array.from({ length: Math.max(slots, chosen.length) }, (_, i) => (
          <div key={i} className={`pluma-slot ${i >= slots ? 'is-locked' : ''}`}>
            <span className="talent-level">{i === 0 ? 'Criação' : `PNv. ${i * 5}`}</span>
            <select
              className="input"
              aria-label={`Magia Navi ${i + 1}`}
              value={chosen[i] ?? ''}
              onChange={(e) => setSlot(i, e.target.value)}
            >
              <option value="">—</option>
              {NAVI_SPELLS.filter((n) => n === chosen[i] || !chosen.includes(n)).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {chosen.includes('Oráculo') && (
        <>
          <hr className="sep" />
          <h3 className="sub">Oráculo</h3>
          <p className="hint">Role 1d100 e aplique o resultado. Depois, a magia fica Reprimida.</p>
          <button
            type="button"
            className="vg-btn vg-btn-secondary vg-btn-md"
            onClick={() => set(['ficha', 'classe', 'oraculo'], Math.floor(Math.random() * 100))}
          >
            <Icon name="dice" size={22} />
            Rolar Oráculo
          </button>
          {result && (
            <p
              className={`oracle ${result.bom === true ? 'good' : result.bom === false ? 'bad' : ''}`}
              role="status"
            >
              <strong>{String(roll).padStart(2, '0')}</strong> — {result.texto}
            </p>
          )}
        </>
      )}
    </section>
  );
}
