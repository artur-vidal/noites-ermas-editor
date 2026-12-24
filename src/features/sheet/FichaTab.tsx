import { Link, useParams } from 'react-router';
import { memo, useState, type FormEvent } from 'react';
import { Button, Card, Icon, Meter, Note, Stamp, StampList, Tip } from '../../ui';
import { useAnimatedNumber } from '../../ui/motion';
import { useGameLists } from '../campaign/gameListsContext';
import { markersLeft, toggleMarker } from '../combat/combat';
import { useDerived, useField, useIsNpcSheet, useSheet, useSheetActions } from './context';
import { DerivedRow } from './DerivedRow';
import { explain, TIER_LABELS, type Derived } from './derived';
import { EquipmentTools } from './EquipmentTools';
import { NumberField, TextField } from './fields';
import { LevelUpNotice, RuleWarnings } from './LevelNotices';
import {
  buffTargetLabel,
  COMBAT_ATTRS,
  newIncrease,
  SOCIAL_SKILLS,
  type CombatAttr,
} from './schema';
import { useSheetBase } from './sheetRoute';
import { SocialIcon } from './SocialIcon';
import { useRemoteFlash } from './useRemoteFlash';

export const FichaTab = memo(function FichaTab() {
  const sheet = useSheet();
  const d = useDerived();
  const npc = useIsNpcSheet();

  return (
    <>
      <Card className={d.inDeathsDoor ? 'sheet-danger' : undefined}>
        {!npc && <LevelUpNotice d={d} seen={sheet.ficha.nivelVisto} />}
        <RuleWarnings warnings={d.warnings} />
        <div className="ficha-top">
          <Vitals d={d} npc={npc} />
          <Equipment />
        </div>
      </Card>

      <Card title="Atributos">
        <div className="attr-boxes">
          {COMBAT_ATTRS.map(({ key, label }) => (
            <AttrBox key={key} attr={key} label={label} d={d} />
          ))}
        </div>
        <DerivedRow d={d} />
      </Card>

      <div className="ficha-pair">
        <div className="ficha-stack">
          <ActiveEffects />
          <FixedIncreasesCard npc={npc} />
        </div>
        {npc ? <NpcSocialCard /> : <SocialCard />}
      </div>
    </>
  );
});

/**
 * PV, Energia and Luck as rulers, with the exact numbers editable underneath. NPC sheets
 * have only PV.
 */
function Vitals({ d, npc }: { d: Derived; npc: boolean }) {
  const sheet = useSheet();
  const v = sheet.ficha.vitais;
  const { set } = useSheetActions();
  const pv = v.pvAtual ?? d.pvMax;
  const energia = v.energiaAtual ?? d.energiaMax;
  const pvFlash = useRemoteFlash(['ficha', 'vitais', 'pvAtual'], ['ficha', 'vitais', 'pvMax']);
  const enFlash = useRemoteFlash(
    ['ficha', 'vitais', 'energiaAtual'],
    ['ficha', 'vitais', 'energiaMax'],
  );

  return (
    <section className="ficha-col" aria-labelledby="vitais-title">
      <h2 id="vitais-title" className="heading sheet-h">
        Vitais
      </h2>

      <div className={`vital ${pvFlash.flash ? 'is-remote' : ''}`}>
        <Meter
          label="Pontos de Vida"
          value={pv}
          max={d.pvMax}
          marks={markersLeft(v.marcadores)}
          lostMarks={v.marcadores}
          onMarker={(i) => set(['ficha', 'vitais', 'marcadores'], toggleMarker(v.marcadores, i))}
        />
        <div className="vital-edit">
          <NumberField
            path={['ficha', 'vitais', 'pvAtual']}
            srLabel="PV atuais"
            placeholder={String(d.pvMax)}
          />
          <span className="vital-sep">/</span>
          <NumberField
            path={['ficha', 'vitais', 'pvMax']}
            srLabel="PV máximos"
            auto={d.pvMaxAuto}
            title={explain(d.pvMaxParts)}
          />
          <StepButtons path={['ficha', 'vitais', 'pvAtual']} what="PV" />
        </div>
      </div>

      {!npc && (
        <div className={`vital ${enFlash.flash ? 'is-remote' : ''}`}>
          <Meter label="Energia" tone="tide" value={energia} max={d.energiaMax} />
          <div className="vital-edit">
            <NumberField
              path={['ficha', 'vitais', 'energiaAtual']}
              srLabel="Energia atual"
              placeholder={String(d.energiaMax)}
            />
            <span className="vital-sep">/</span>
            <NumberField
              path={['ficha', 'vitais', 'energiaMax']}
              srLabel="Energia máxima"
              auto={d.energiaMaxAuto}
              title={explain(d.energiaMaxParts)}
            />
            <StepButtons path={['ficha', 'vitais', 'energiaAtual']} what="Energia" />
          </div>
        </div>
      )}
      {!npc && d.energyPenalty > 0 && (
        <Note tone="blood">
          energia negativa: −{d.energyPenalty} VIT e −{d.energyPenalty} AGI
          {d.passedOut && ' · VIT em 0: desmaiado até o fim do combate'}
        </Note>
      )}

      {!npc && (
        <Meter
          label="Sorte"
          tone="ember"
          value={v.cargasSorte ?? 0}
          max={Math.max(1, d.attr.SOR.total)}
          compact
        />
      )}

      <div className="vital-fields">
        {!npc && (
          <NumberField
            path={['ficha', 'vitais', 'cargasSorte']}
            label="Cargas de Sorte"
            placeholder={`/ ${d.attr.SOR.total}`}
          />
        )}
        <NumberField path={['ficha', 'vitais', 'reducaoDano']} label="Red. de dano" />
        <div className="vg-field sheet-field">
          <span className="vg-field-label">Movimento</span>
          <span className="sheet-readout">{d.movimento}</span>
        </div>
      </div>
      {d.reducaoDanoParts.some((p) => p.source !== 'Ficha') && (
        <p className="small sheet-muted">
          Redução de dano total: <strong>{d.reducaoDano}</strong> ({explain(d.reducaoDanoParts)})
        </p>
      )}
    </section>
  );
}

function StepButtons({ path, what }: { path: string[]; what: string }) {
  const [value, setValue] = useField<number | null>(path);
  const step = (delta: number) => setValue((value ?? 0) + delta, 0);
  return (
    <div className="steps" role="group" aria-label={`Ajuste rápido de ${what}`}>
      {[-5, -1].map((s) => (
        <button key={s} type="button" className="step" onClick={() => step(s)}>
          {s}
        </button>
      ))}
      {[1, 5].map((s) => (
        <button key={s} type="button" className="step" onClick={() => step(s)}>
          +{s}
        </button>
      ))}
    </div>
  );
}

function Equipment() {
  return (
    <section className="ficha-col" aria-labelledby="equip-title">
      <h2 id="equip-title" className="heading sheet-h">
        Equipamento principal
      </h2>
      <EquipmentTools />
      <TextField path={['ficha', 'equipamento', 'arma', 'nome']} label="Arma" />
      <div className="sheet-row">
        <TextField path={['ficha', 'equipamento', 'arma', 'dano']} label="Dano" />
        <TextField path={['ficha', 'equipamento', 'arma', 'alcance']} label="Alcance" />
      </div>
      <TextField path={['ficha', 'equipamento', 'arma', 'efeito']} label="Efeito" />
      <div className="sheet-row">
        <TextField
          path={['ficha', 'equipamento', 'armadura', 'nome']}
          label="Armadura"
          className="grow-2"
        />
        <TextField path={['ficha', 'equipamento', 'armadura', 'reducao']} label="Red. de dano" />
      </div>
      <TextField path={['ficha', 'equipamento', 'armadura', 'efeito']} label="Efeito" />
      <TextField
        path={['ficha', 'equipamento', 'acessorio', 'nome']}
        label="Acessório"
        placeholder="Nenhum acessório"
      />
      <TextField path={['ficha', 'equipamento', 'acessorio', 'efeito']} label="Efeito" />
    </section>
  );
}

/**
 * One attribute: the total in a box (green when raised, red when lowered), the breakdown in
 * a Tip, and the base value and buff sum underneath.
 */
function AttrBox({ attr, label, d }: { attr: CombatAttr; label: string; d: Derived }) {
  const { id } = useParams();
  const base = useSheetBase();
  const a = d.attr[attr];
  const total = useAnimatedNumber(a.total);
  const flash = useRemoteFlash(['ficha', 'combate', attr, 'base']);
  const extra = a.total - (a.base ?? 0);
  const mood = a.buffs + a.persona + a.other > 0 ? 'up' : extra < 0 ? 'down' : '';
  return (
    <div className={`attr-box ${mood ? `is-${mood}` : ''} ${flash.flash ? 'is-remote' : ''}`}>
      <span className="attr-box-head">
        <span className="vg-field-label">{label}</span>
        <Tip label={`Origem: ${attr}`}>{explain(a.parts) || 'Sem valor ainda.'}</Tip>
      </span>
      <span className="attr-box-total" aria-label={`${label} total`}>
        {total}
      </span>
      <div className="attr-box-parts">
        <NumberField
          path={['ficha', 'combate', attr, 'base']}
          srLabel={`${label} base`}
          placeholder="base"
          inputClassName="input-xs"
        />
        <Link
          to={`${base}/${id}/combate`}
          className={`attr-bonus ${a.buffs > 0 ? 'pos' : a.buffs < 0 ? 'neg' : ''}`}
          aria-label={`${label} bônus`}
          title="Buffs ativos, aumentos fixos, equipamento e classe. Clique para editar os buffs na aba Combate."
        >
          {a.buffs === 0 ? 'bônus' : a.buffs > 0 ? `+${a.buffs}` : a.buffs}
        </Link>
      </div>
      {a.persona !== 0 && (
        <span className="attr-box-note">
          {a.persona > 0 ? '+' : ''}
          {a.persona} Persona
        </span>
      )}
      {a.other !== 0 && (
        <span className="attr-box-note is-neg">
          {a.other > 0 ? '+' : ''}
          {a.other} efeitos
        </span>
      )}
    </div>
  );
}

/** What is active right now, as stamps. Editing happens in the Combate tab. */
function ActiveEffects() {
  const sheet = useSheet();
  const { id } = useParams();
  const base = useSheetBase();
  const { statuses } = useGameLists();
  const status = sheet.ficha.status.filter((s) => s.ativo);
  const buffs = sheet.ficha.buffs.filter((b) => b.ativo && b.valor);
  const names = new Map(statuses.map((s) => [s.key, s.nome]));
  return (
    <Card
      title="Buffs e condições"
      eyebrow="Ativos agora"
      actions={
        <Link to={`${base}/${id}/combate`} className="vg-btn vg-btn-secondary vg-btn-sm">
          <Icon name="plus" size={16} />
          <span className="vg-btn-label">Adicionar</span>
        </Link>
      }
    >
      {status.length + buffs.length === 0 ? (
        <Note tone="pencil">nada ativo agora</Note>
      ) : (
        <StampList label="Efeitos ativos">
          {status.map((s) => (
            <Stamp key={s.id} tone="blood">
              {names.get(s.key) ?? s.nome}
              {s.rodadas !== null ? ` · ${s.rodadas}` : ''}
            </Stamp>
          ))}
          {buffs.map((b) => (
            <Stamp key={b.id} tone={(b.valor ?? 0) > 0 ? 'glow' : 'blood'}>
              {buffTargetLabel(b.alvo)} {(b.valor ?? 0) > 0 ? '+' : ''}
              {b.valor}
              {b.duracao !== null ? ` · ${b.duracao}` : ''}
            </Stamp>
          ))}
        </StampList>
      )}
    </Card>
  );
}

function SocialCard() {
  const d = useDerived();
  return (
    <Card title="Habilidades sociais" eyebrow="Grau pelos pontos">
      <div className="social-grid" role="table" aria-label="Habilidades sociais">
        <div className="social-row social-head" role="row">
          <span role="columnheader" aria-label="Ícone" />
          <span role="columnheader">Habilidade</span>
          <span role="columnheader" className="vg-field-label social-pts-head">
            pontos
            <Tip label="Ajuda: pontos sociais">
              Total à esquerda. À direita, em cima, os pontos de base (distribuídos por nível); em
              baixo, o bônus: atividades, aumentos fixos, Persona e equipamento.
            </Tip>
          </span>
          <span role="columnheader" className="social-grau-head">
            <span className="vg-field-label">grau</span>
            <Tip label="Ajuda: como o grau é calculado">
              Vem do total de pontos; buffs sociais somam Grau.
            </Tip>
          </span>
          <span role="columnheader" className="vg-field-label">
            título
          </span>
        </div>
        {SOCIAL_SKILLS.map(({ key, label }) => {
          const s = d.social[key];
          return (
            <div key={key} className="social-row" role="row">
              <span role="cell" className="social-icon-cell">
                <SocialIcon skill={key} label={label} size={26} />
              </span>
              <span role="rowheader" className="body-strong social-name">
                {label}
              </span>
              <span role="cell" className="social-pts">
                <span className="social-total" aria-label={`${label} total`}>
                  {s.total}
                </span>
                <span className="social-pts-stack">
                  <NumberField
                    path={['ficha', 'social', key, 'pontos']}
                    srLabel={`${label} pontos`}
                    placeholder="base"
                    inputClassName="input-xs"
                  />
                  <span
                    className="social-bonus"
                    aria-label={`${label} bônus`}
                    title="Atividades, aumentos fixos, Persona e equipamento"
                  >
                    {s.bonus > 0 ? `+${s.bonus}` : s.bonus}
                  </span>
                </span>
              </span>
              <span
                role="cell"
                className={`social-grau ${s.buffs > 0 ? 'is-up' : s.buffs < 0 ? 'is-down' : ''}`}
                aria-label={`${label} grau`}
                title={
                  s.buffs !== 0
                    ? `Grau ${TIER_LABELS[s.baseTier]} pelos pontos, ${s.buffs > 0 ? '+' : ''}${s.buffs} de buffs`
                    : undefined
                }
              >
                {TIER_LABELS[s.tier]}
                {s.buffs !== 0 && (
                  <span className="social-grau-buff">
                    {s.buffs > 0 ? '+' : ''}
                    {s.buffs}
                  </span>
                )}
              </span>
              <span role="cell" className="social-title" aria-label={`${label} título`}>
                {s.title}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** NPC sheets: the GM picks each Grau directly (buffs still add to it). */
function NpcSocialCard() {
  const d = useDerived();
  const sheet = useSheet();
  const { set } = useSheetActions();
  return (
    <Card title="Habilidades sociais" eyebrow="Grau definido pelo mestre">
      <div className="social-grid is-npc" role="table" aria-label="Habilidades sociais">
        <div className="social-row social-head" role="row">
          <span role="columnheader" aria-label="Ícone" />
          <span role="columnheader">Habilidade</span>
          <span role="columnheader" className="vg-field-label">
            grau
          </span>
          <span role="columnheader" className="vg-field-label">
            título
          </span>
        </div>
        {SOCIAL_SKILLS.map(({ key, label }) => {
          const s = d.social[key];
          const stored = sheet.ficha.social[key].grau;
          return (
            <div key={key} className="social-row" role="row">
              <span role="cell" className="social-icon-cell">
                <SocialIcon skill={key} label={label} size={26} />
              </span>
              <span role="rowheader" className="body-strong social-name">
                {label}
              </span>
              <span role="cell" className="social-grau-pick">
                <span className="vg-select">
                  <select
                    className="vg-input"
                    aria-label={`${label} grau`}
                    value={String(typeof stored === 'number' ? stored : s.baseTier)}
                    onChange={(e) => set(['ficha', 'social', key, 'grau'], Number(e.target.value))}
                  >
                    {TIER_LABELS.map((t, i) => (
                      <option key={t} value={i}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <Icon name="chevron-right" size={16} className="vg-select-caret" />
                </span>
                {s.buffs !== 0 && (
                  <span
                    className={`social-grau-buff ${s.buffs > 0 ? 'is-up' : 'is-down'}`}
                    title={`Grau ${TIER_LABELS[s.tier]} com os buffs`}
                  >
                    {s.buffs > 0 ? '+' : ''}
                    {s.buffs}
                  </span>
                )}
              </span>
              <span role="cell" className="social-title" aria-label={`${label} título`}>
                {s.title}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

const INCREASE_TARGETS: { group: string; items: { key: string; label: string }[] }[] = [
  { group: 'Combate', items: COMBAT_ATTRS.map((a) => ({ key: a.key, label: a.label })) },
  { group: 'Social (pontos)', items: SOCIAL_SKILLS.map((s) => ({ key: s.key, label: s.label })) },
];
const increaseLabel = (key: string) =>
  INCREASE_TARGETS.flatMap((g) => g.items).find((t) => t.key === key)?.label ?? key;

/**
 * Plain, permanent increases (an item, training, a blessing): origin, attribute and value.
 * They add to the attribute's bonus like buffs, but never show up as active effects.
 */
function FixedIncreasesCard({ npc }: { npc: boolean }) {
  const sheet = useSheet();
  // NPC sheets have no social points (the Grau is set directly): combat targets only.
  const groups = npc ? INCREASE_TARGETS.slice(0, 1) : INCREASE_TARGETS;
  const { set } = useSheetActions();
  const list = sheet.ficha.aumentos ?? [];
  const [alvo, setAlvo] = useState<string>('FOR');
  const [valor, setValor] = useState('1');
  const [origem, setOrigem] = useState('');

  function add(e: FormEvent) {
    e.preventDefault();
    const v = Number(valor.replace(',', '.'));
    if (!Number.isFinite(v) || v === 0) return;
    set(['ficha', 'aumentos'], [...list, newIncrease(alvo, v, origem.trim())]);
    setOrigem('');
    setValor('1');
  }

  return (
    <Card
      title="Aumentos fixos"
      actions={
        <Tip label="Ajuda: aumentos fixos">
          Aumentos simples e permanentes. Somam no bônus do atributo (como os buffs), mas não
          aparecem como efeitos ativos.
        </Tip>
      }
    >
      <form className="fixed-add" onSubmit={add} aria-label="Novo aumento fixo">
        <label className="vg-field fixed-add-origin">
          <span className="vg-field-label">Origem</span>
          <input
            className="vg-input"
            placeholder="ex.: Treino com o mestre"
            value={origem}
            maxLength={80}
            onChange={(e) => setOrigem(e.target.value)}
          />
        </label>
        <label className="vg-field">
          <span className="vg-field-label">Alvo</span>
          <span className="vg-select">
            <select className="vg-input" value={alvo} onChange={(e) => setAlvo(e.target.value)}>
              {groups.map((g) => (
                <optgroup key={g.group} label={g.group}>
                  {g.items.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <Icon name="chevron-right" size={16} className="vg-select-caret" />
          </span>
        </label>
        <label className="vg-field fixed-add-num">
          <span className="vg-field-label">Valor</span>
          <input
            className="vg-input vg-input-num vg-input-num-fixed-buff"
            inputMode="numeric"
            value={valor}
            onChange={(e) => setValor(e.target.value.replace(/[^\d,.-]/g, ''))}
          />
        </label>
        <Button type="submit" variant="secondary" size="sm" icon="plus">
          Adicionar
        </Button>
      </form>
      {list.length === 0 ? (
        <Note tone="pencil">nenhum aumento</Note>
      ) : (
        <ul className="plain-list fixed-list" aria-label="Aumentos fixos">
          {list.map((a, i) => (
            <li key={a.id} className="fixed-row">
              <span className="fixed-origin">{a.origem || 'Aumento fixo'}</span>
              <span className="fixed-target">{increaseLabel(a.alvo)}</span>
              <span className={`fixed-value ${(a.valor ?? 0) < 0 ? 'is-neg' : ''}`}>
                {(a.valor ?? 0) > 0 ? '+' : ''}
                {a.valor}
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                aria-label={`Tirar aumento ${a.origem || increaseLabel(a.alvo)}`}
                onClick={() =>
                  set(
                    ['ficha', 'aumentos'],
                    list.filter((_, j) => j !== i),
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
