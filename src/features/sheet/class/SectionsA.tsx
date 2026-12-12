import { useState } from 'react';
import { Button, Icon, Note, Tip } from '../../../ui';
import { classDef, PLUMA_EFFECTS } from '../../../rules/classes';
import { parseTier } from '../../../rules/persona';
import { useDerived, useSheetActions, useSheet } from '../context';
import { spendUsePatch, usesLeft } from '../classUses';
import { NumberField, TextArea } from '../fields';
import { SpellsCard } from '../PersonaTab';
import { COMBAT_ATTRS, emptyClassEntry, newBuff, newStatus, SOCIAL_SKILLS } from '../schema';
import { ClassEntryList } from './ClassCards';

const FRENZY_ATTRS = ['FOR', 'MAG', 'TEC', 'AGI'] as const;

/** Supressor (Modo Orguia) / Inocente (Poder dos Monolitos): activate and end the frenzy. */
export function FrenesiSection({ variant }: { variant: 'orguia' | 'monolitos' }) {
  const sheet = useSheet();
  const { set } = useSheetActions();
  const d = useDerived();
  const def = classDef(sheet.ficha.identidade.classe);
  const use = def?.uses.find((u) => u.id === 'frenesi');
  if (!use) return null;
  const nome = use.nome;
  const ativo = sheet.ficha.classe.frenesiAtivo;
  const left = usesLeft(sheet, use, d.level);
  const endStatus =
    variant === 'orguia'
      ? { key: 'choque', nome: 'Choque' }
      : { key: 'derrubado', nome: 'Derrubado' };

  function activate() {
    const p = spendUsePatch(sheet, use!, d.level, 1);
    set(p.path, p.value);
    set(
      ['ficha', 'buffs'],
      [...sheet.ficha.buffs, ...FRENZY_ATTRS.map((a) => ({ ...newBuff(a, 2, nome), duracao: 3 }))],
    );
    set(['ficha', 'classe', 'frenesiAtivo'], true);
  }

  function end() {
    const energia = sheet.ficha.vitais.energiaAtual ?? d.energiaMax;
    const lost = Math.ceil(d.energiaMax / 2);
    set(
      ['ficha', 'buffs'],
      sheet.ficha.buffs.filter((b) => b.nome !== nome),
    );
    set(['ficha', 'vitais', 'energiaAtual'], energia - lost);
    set(
      ['ficha', 'status'],
      [...sheet.ficha.status, { ...newStatus(endStatus.key, endStatus.nome), rodadas: 1 }],
    );
    set(['ficha', 'classe', 'frenesiAtivo'], false);
  }

  return (
    <section className={`card ${ativo ? 'notice' : ''}`}>
      <div>
        <h2 className="card-title">{nome}</h2>
        <p className="hint">{use.resumo}</p>
      </div>
      {ativo ? (
        <>
          <p>
            <strong className="status-on">Ativo.</strong> Os +2 estão em Combate → Buffs (3
            rodadas).
          </p>
          <button type="button" className="vg-btn vg-btn-primary vg-btn-md" onClick={end}>
            Encerrar {nome} (−{Math.ceil(d.energiaMax / 2)} Energia, {endStatus.nome})
          </button>
        </>
      ) : (
        <button
          type="button"
          className="vg-btn vg-btn-primary vg-btn-md"
          disabled={left === 0}
          onClick={activate}
        >
          {left === 0 ? 'Já usado hoje' : `Ativar ${nome}`}
        </button>
      )}
    </section>
  );
}

/** Supressor (any level) / Inocente (even levels): trade a social point for a combat point. */
export function TrocaPontosSection() {
  const d = useDerived();
  const key = d.classe.def?.key;
  return (
    <section className="card">
      <div>
        <h2 className="card-title">
          {key === 'inocente' ? 'Máquina Otimizada' : 'Máquina de Guerra'}
        </h2>
        <p className="hint">
          {key === 'inocente'
            ? 'Em níveis pares, troque o ganho de 1 ponto social por +1 de combate.'
            : 'Ao subir de nível, troque 1 ponto do ganho social por +1 de combate.'}{' '}
          Os pontos esperados na Ficha já consideram as trocas.
        </p>
      </div>
      <div className="row-wrap">
        <NumberField
          path={['ficha', 'classe', 'trocas']}
          label="Trocas feitas"
          style={{ flex: '0 1 140px' }}
        />
        <p className="hint">Permitidas até agora: {d.classe.trocasPermitidas ?? 0}</p>
      </div>
    </section>
  );
}

/** Emergente: Cartas de Magia (2 × Tier PM each) and PM → social points. */
export function CartasMagiaSection() {
  const sheet = useSheet();
  const { set } = useSheetActions();
  const persona = sheet.personas[0];
  const pm = persona?.pm ?? 0;
  const cards = sheet.ficha.classe.cartasMagia;
  const [spell, setSpell] = useState('');
  const [convert, setConvert] = useState('1');
  const [skill, setSkill] = useState<string>(SOCIAL_SKILLS[0].key);
  const [msg, setMsg] = useState<string | null>(null);
  const deck = persona?.magias.filter((m) => m.nome) ?? [];

  function createCard() {
    const m = deck.find((x) => x.nome === spell);
    if (!m) return;
    const tier = parseTier(m.grau);
    if (!tier) {
      setMsg('Preencha o Grau da magia na aba Persona para calcular o custo.');
      return;
    }
    const cost = tier * 2;
    if (pm < cost) {
      setMsg(`Precisa de ${cost} PM (a Persona tem ${pm}).`);
      return;
    }
    set(['personas', '0', 'pm'], pm - cost);
    set(['ficha', 'classe', 'cartasMagia'], [...cards, emptyClassEntry(m.nome, tier)]);
    setMsg(`Carta de ${m.nome} criada por ${cost} PM.`);
  }

  function convertPm() {
    const x = Math.floor(Number(convert));
    if (!x || x < 1 || x > pm) return;
    // Earned in play: goes to the additional points, outside the level-up distribution.
    const cur = sheet.ficha.social[skill as keyof typeof sheet.ficha.social].adicionais ?? 0;
    set(['personas', '0', 'pm'], pm - x);
    set(['ficha', 'social', skill, 'adicionais'], cur + x);
    setMsg(
      `${x} PM convertidos em pontos de ${SOCIAL_SKILLS.find((s) => s.key === skill)?.label}.`,
    );
  }

  return (
    <section className="card cls-cartas" aria-labelledby="cartas-title">
      <div className="cls-section-head">
        <h2 id="cartas-title" className="card-title cls-title-tip">
          Cartas de Magia
          <Tip label="Ajuda: como criar cartas">
            Fora de combate: gaste PM = 2 × Grau de uma magia do deck para criar uma carta de uso
            único que qualquer Usuário pode usar.
          </Tip>
        </h2>
        <span className="data sheet-muted">
          PM da Persona Inicial <b className="cls-pm">{pm}</b>
        </span>
      </div>
      {msg && (
        <p className="cls-msg" role="status">
          <Note tone="glow" write key={msg}>
            {msg}
          </Note>
        </p>
      )}
      <ClassEntryList
        path={['ficha', 'classe', 'cartasMagia']}
        items={cards}
        nomeLabel="Magia"
        valorLabel="Grau"
        usadaLabel="Usada"
        addLabel="carta à mão"
        cards
      />
      <div className="cls-form">
        <div className="vg-field cls-form-grow">
          <label className="vg-field-label" htmlFor="carta-magia">
            Magia do deck
          </label>
          <div className="vg-select">
            <select
              id="carta-magia"
              className="vg-input"
              value={spell}
              onChange={(e) => setSpell(e.target.value)}
            >
              <option value="">—</option>
              {deck.map((m, i) => (
                <option key={i} value={m.nome}>
                  {m.nome} {m.grau ? `(Grau ${m.grau})` : ''}
                </option>
              ))}
            </select>
            <Icon name="chevron-right" size={16} className="vg-select-caret" />
          </div>
        </div>
        <Button icon="plus" disabled={!spell} onClick={createCard}>
          Criar carta
        </Button>
      </div>

      <div className="cls-subsection">
        <h3 className="heading sheet-h cls-title-tip">
          PM em pontos sociais
          <Tip label="Ajuda: converter PM">
            Cada PM da Persona Inicial vira 1 ponto na habilidade social escolhida.
          </Tip>
        </h3>
        <div className="cls-form">
          <div className="vg-field">
            <label className="vg-field-label" htmlFor="pm-conv">
              PM
            </label>
            <input
              id="pm-conv"
              className="vg-input vg-input-num"
              value={convert}
              onChange={(e) => setConvert(e.target.value)}
            />
          </div>
          <div className="vg-field cls-form-grow">
            <label className="vg-field-label" htmlFor="pm-skill">
              Habilidade
            </label>
            <div className="vg-select">
              <select
                id="pm-skill"
                className="vg-input"
                value={skill}
                onChange={(e) => setSkill(e.target.value)}
              >
                {SOCIAL_SKILLS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <Icon name="chevron-right" size={16} className="vg-select-caret" />
            </div>
          </div>
          <Button variant="secondary" onClick={convertPm}>
            Converter
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Sombra: Essência Cognitiva — Natural Ability, PM de Sombra and a deck of its own. */
export function EssenciaSombraSection() {
  const sheet = useSheet();
  const d = useDerived();
  const base = ['ficha', 'classe', 'sombra'];
  return (
    <>
      <section className="card">
        <div>
          <h2 className="card-title">Essência Cognitiva</h2>
          <p className="hint">
            Habilidade Natural, PM e magias próprios, separados da Persona — funcionam mesmo sem
            manifestá-la. Copie magias de decks de outros Usuários (com consentimento), sem
            restrição de Tipo.
          </p>
        </div>
        <TextArea
          path={[...base, 'habilidadeNatural']}
          label="Habilidade Natural (Sombra)"
          rows={2}
        />
        <div className="row-wrap">
          <NumberField path={[...base, 'pm']} label="PM de Sombra" style={{ flex: '0 1 140px' }} />
          <p className="hint">
            Ganhos até agora: {d.classe.sombraPmGanho} (3 na criação + o ganho social de cada
            nível).
          </p>
        </div>
      </section>
      <SpellsCard base={base} magias={sheet.ficha.classe.sombra.magias} title="Deck da Sombra" />
    </>
  );
}

/** Tocha: Pluma Coalescente — one effect at creation, another at levels 5/10/15/20. */
export function PlumaSection() {
  const sheet = useSheet();
  const { set } = useSheetActions();
  const d = useDerived();
  const chosen = sheet.ficha.classe.pluma;
  const slots = d.classe.plumaSlots;
  const path = ['ficha', 'classe', 'pluma'];

  function setSlot(i: number, key: string, alvo = '') {
    const next = [...chosen];
    next[i] = { key, alvo };
    set(
      path,
      next.filter((x) => x && x.key),
    );
  }

  return (
    <section className="card">
      <div>
        <h2 className="card-title">Pluma Coalescente</h2>
        <p className="hint">
          Acessório exclusivo. Um efeito na criação e mais um nos níveis 5, 10, 15 e 20 (cada efeito
          uma vez). Efeitos numéricos já entram na ficha. Espaços liberados: {slots}.
        </p>
      </div>
      <div className="stack">
        {Array.from({ length: Math.max(slots, chosen.length) }, (_, i) => {
          const cur = chosen[i];
          const fx = PLUMA_EFFECTS.find((e) => e.key === cur?.key);
          const locked = i >= slots;
          return (
            <div key={i} className={`pluma-slot ${locked ? 'is-locked' : ''}`}>
              <span className="talent-level">{i === 0 ? 'Criação' : `Nv. ${i * 5}`}</span>
              <select
                className="input"
                aria-label={`Efeito da Pluma ${i + 1}`}
                value={cur?.key ?? ''}
                onChange={(e) => setSlot(i, e.target.value)}
              >
                <option value="">—</option>
                {PLUMA_EFFECTS.filter(
                  (e) => e.key === cur?.key || !chosen.some((c) => c.key === e.key),
                ).map((e) => (
                  <option key={e.key} value={e.key}>
                    {e.nome}
                  </option>
                ))}
              </select>
              {fx && 'precisa' in fx && (
                <select
                  className="input"
                  aria-label={`Alvo do efeito da Pluma ${i + 1}`}
                  value={cur?.alvo ?? ''}
                  onChange={(e) => setSlot(i, cur!.key, e.target.value)}
                >
                  <option value="">Escolha…</option>
                  {(fx.precisa === 'combate' ? COMBAT_ATTRS : SOCIAL_SKILLS).map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
