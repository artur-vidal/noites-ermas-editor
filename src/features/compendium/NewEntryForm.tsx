import { useState, type FormEvent } from 'react';
import { Button, Field, Input, Select, TextArea } from '../../ui';
import { ElementIcon } from '../sheet/ElementIcon';
import { RESISTANCE_ICONS, TYPE_ICONS } from '../sheet/elements';
import { ARCANAS, RESISTANCE_KEYS, RESISTANCE_VALUES } from '../sheet/schema';
import {
  saveTableEntry,
  type CompendiumEntry,
  type CompendiumKind,
  type PersonaSkill,
} from './compendium';
import { NEW_LABEL, SPELL_TYPES, TIERS } from './newEntry';

const WEAPON_CATEGORIES = [
  'Adaga',
  'Arco',
  'Arma Longa',
  'Arma de Fogo',
  'Chicote',
  'Escudo',
  'Espada',
  'Luva',
  'Manopla',
  'Grimório (Capa)',
];
const ITEM_SECTIONS = [
  'PV',
  'Energia',
  'Ressuscitar',
  'Itens de Consumo',
  'Efeitos de Batalha',
  'Ferramentas',
  'Mistos',
  'Revestimentos',
];
/** Pictures in game-assets/equipment (keys) with a name to choose by. */
const EQUIPMENT_ICONS: [string, string][] = [
  ['', 'Sem ícone'],
  ['knives', 'Faca'],
  ['katanas', 'Katana'],
  ['scimitars', 'Cimitarra'],
  ['lightsabers', 'Sabre de luz'],
  ['axes', 'Machado'],
  ['maces', 'Maça'],
  ['fists', 'Punhos'],
  ['whips', 'Chicote'],
  ['slingshots', 'Arco / estilingue'],
  ['protectors', 'Escudo'],
  ['pistols', 'Pistola'],
  ['revolvers', 'Revólver'],
  ['rifles', 'Rifle'],
  ['shotguns', 'Escopeta'],
  ['smgs', 'Metralhadora'],
  ['grenade-launchers', 'Lança-granadas'],
  ['laser-gun', 'Arma laser'],
  ['cards', 'Cartas'],
  ['accessories', 'Acessório'],
  ['outfits', 'Roupa'],
  ['keys', 'Chave'],
  ['hp-item', 'Item de PV'],
  ['sp-item', 'Item de Energia'],
  ['consumables', 'Consumível'],
  ['tools', 'Ferramenta'],
  ['crafting', 'Material'],
  ['maps', 'Mapa'],
  ['treasure', 'Tesouro'],
];
const ATTRS = ['FOR', 'MAG', 'TEC', 'AGI', 'VIT', 'SOR'] as const;
const PERSONA_TYPES = Object.keys(TYPE_ICONS);

type Values = Record<string, string>;

/**
 * GM: a new entry of the open tab, made by the table. It joins the compendium like the book's
 * ("Mesa" as the source) and survives re-importing the book file.
 */
export function NewEntryForm({
  kind,
  onSaved,
  onCancel,
}: {
  kind: CompendiumKind;
  onSaved: (e: CompendiumEntry) => void;
  onCancel: () => void;
}) {
  const [v, setV] = useState<Values>({});
  const [passiva, setPassiva] = useState(false);
  const [tipos, setTipos] = useState<string[]>([]);
  const [res, setRes] = useState<Record<string, string>>({});
  const [skills, setSkills] = useState<PersonaSkill[]>([]);
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (k: string) => (value: string) => setV((x) => ({ ...x, [k]: value }));
  const val = (k: string) => v[k] ?? '';
  const text = (k: string, label: string, extra?: { placeholder?: string }) => (
    <Field label={label}>
      <Input value={val(k)} onChange={(e) => set(k)(e.target.value)} {...extra} />
    </Field>
  );
  const long = (k: string, label: string, rows = 3) => (
    <Field label={label} className="comp-new-wide">
      <TextArea rows={rows} value={val(k)} onChange={(e) => set(k)(e.target.value)} />
    </Field>
  );
  const choose = (k: string, label: string, options: string[] | [string, string][]) => (
    <Field label={label}>
      <Select value={val(k)} onChange={(e) => set(k)(e.target.value)}>
        <option value="">—</option>
        {options.map((o) =>
          Array.isArray(o) ? (
            o[0] ? (
              <option key={o[0]} value={o[0]}>
                {o[1]}
              </option>
            ) : null
          ) : (
            <option key={o} value={o}>
              {o}
            </option>
          ),
        )}
      </Select>
    </Field>
  );

  function dados(): Record<string, unknown> {
    const pick = (...keys: string[]) =>
      Object.fromEntries(keys.map((k) => [k, val(k).trim()]).filter(([, x]) => x));
    switch (kind) {
      case 'magia':
        return {
          ...pick('tipo', 'tier', 'custo', 'categorias', 'tempo', 'alcance', 'duracao'),
          ...pick('efeito', 'descricao'),
          grupo: val('tipo'),
          passiva,
        };
      case 'arma':
        return pick('categoria', 'dano', 'alcance', 'extra', 'custo', 'descricao', 'icone');
      case 'armadura':
        return pick('reducao', 'bonus', 'custo', 'descricao');
      case 'acessorio':
        return {
          ...pick('efeito', 'raridade', 'custo', 'descricao', 'icone'),
          secao: 'Acessórios',
        };
      case 'item':
        return pick('secao', 'efeito', 'raridade', 'custo', 'descricao', 'icone');
      case 'persona': {
        const atributos = Object.fromEntries(
          ATTRS.map((a) => [a, Number(val(`attr-${a}`))]).filter(
            ([, n]) => Number.isFinite(n) && n,
          ),
        );
        return {
          ...pick('arcana', 'bonus', 'carta', 'recompensa', 'habilidadeNatural', 'disposicao'),
          ...pick('descricao'),
          nivel: Number(val('nivel')) || 1,
          pv: Number(val('pv')) || 0,
          atributos,
          tipos,
          tipo: tipos.join(' / '),
          resistencias: Object.fromEntries(Object.entries(res).filter(([, x]) => x)),
          habilidades: skills.filter((s) => s.nome.trim()),
        };
      }
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!val('nome').trim()) {
      setError('Dê um nome.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveTableEntry(kind, val('nome').trim(), dados(), hidden));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="comp-new" onSubmit={(e) => void submit(e)} aria-label={NEW_LABEL[kind]}>
      <header className="comp-new-head">
        <p className="eyebrow comp-panel-eyebrow">Da mesa</p>
        <h2 className="title comp-panel-title">{NEW_LABEL[kind]}</h2>
      </header>

      <div className="comp-new-grid">
        <Field label="Nome" className="comp-new-wide">
          <Input
            value={val('nome')}
            maxLength={120}
            onChange={(e) => set('nome')(e.target.value)}
          />
        </Field>

        {kind === 'magia' && (
          <>
            {choose('tipo', 'Tipo', SPELL_TYPES)}
            {choose('tier', 'Tier', TIERS)}
            {text('custo', 'Custo', { placeholder: '2 Energia' })}
            {text('tempo', 'Tempo', { placeholder: 'Padrão' })}
            {text('alcance', 'Alcance')}
            {text('duracao', 'Duração')}
            {text('categorias', 'Categorias')}
            <label className="comp-new-check">
              <input
                type="checkbox"
                checked={passiva}
                onChange={(e) => setPassiva(e.target.checked)}
              />
              Passiva
            </label>
            {long('efeito', 'Efeito')}
          </>
        )}

        {kind === 'arma' && (
          <>
            {choose('categoria', 'Categoria', WEAPON_CATEGORIES)}
            {text('dano', 'Dano', { placeholder: 'FORd6 + 2' })}
            {text('alcance', 'Alcance')}
            {text('custo', 'Custo', { placeholder: '3 PR' })}
            {choose('icone', 'Ícone', EQUIPMENT_ICONS)}
            {long('extra', 'Extra')}
          </>
        )}

        {kind === 'armadura' && (
          <>
            {text('reducao', 'Redução de dano', { placeholder: '2VIT' })}
            {text('custo', 'Custo')}
            {long('bonus', 'Bônus', 2)}
          </>
        )}

        {(kind === 'acessorio' || kind === 'item') && (
          <>
            {kind === 'item' && choose('secao', 'Seção', ITEM_SECTIONS)}
            {text('raridade', 'Raridade')}
            {text('custo', 'Custo')}
            {choose('icone', 'Ícone', EQUIPMENT_ICONS)}
            {long('efeito', 'Efeito')}
          </>
        )}

        {kind === 'persona' && (
          <>
            {choose('arcana', 'Arcana', [...ARCANAS])}
            {text('nivel', 'Nível', { placeholder: '1' })}
            {text('pv', 'PV')}
            {text('disposicao', 'Disposição')}

            <fieldset className="comp-new-wide comp-new-set">
              <legend className="vg-field-label">Atributos</legend>
              <div className="comp-new-attrs">
                {ATTRS.map((a) => (
                  <Field key={a} label={a}>
                    <Input
                      inputMode="numeric"
                      value={val(`attr-${a}`)}
                      onChange={(e) => set(`attr-${a}`)(e.target.value.replace(/[^\d-]/g, ''))}
                    />
                  </Field>
                ))}
              </div>
            </fieldset>

            <fieldset className="comp-new-wide comp-new-set">
              <legend className="vg-field-label">Tipos</legend>
              <div className="comp-new-types">
                {PERSONA_TYPES.map((t) => (
                  <label key={t} className={`comp-type ${tipos.includes(t) ? 'is-on' : ''}`}>
                    <input
                      type="checkbox"
                      checked={tipos.includes(t)}
                      onChange={(e) =>
                        setTipos((l) => (e.target.checked ? [...l, t] : l.filter((x) => x !== t)))
                      }
                    />
                    <ElementIcon icon={TYPE_ICONS[t]} label={t} showLabel />
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="comp-new-wide comp-new-set">
              <legend className="vg-field-label">Interações</legend>
              <div className="comp-new-res">
                {RESISTANCE_KEYS.map((r) => (
                  <label key={r.key} className="comp-new-res-row">
                    <ElementIcon icon={RESISTANCE_ICONS[r.key]} label={r.label} showLabel />
                    <select
                      className="input"
                      aria-label={`Interação com ${r.label}`}
                      value={res[r.key] ?? ''}
                      onChange={(e) => setRes((x) => ({ ...x, [r.key]: e.target.value }))}
                    >
                      {RESISTANCE_VALUES.map((x) => (
                        <option key={x} value={x}>
                          {x || '—'}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </fieldset>

            {text('bonus', 'Bônus de Habilidade', { placeholder: '+2 AGI, +1 FOR' })}
            {text('carta', 'Carta de Magia')}
            {text('recompensa', 'Recompensa')}
            {long('habilidadeNatural', 'Habilidade Natural', 2)}

            <fieldset className="comp-new-wide comp-new-set">
              <legend className="vg-field-label">Habilidades</legend>
              {skills.map((s, i) => (
                <div key={i} className="comp-new-skill">
                  <Field label={`Habilidade ${i + 1}`}>
                    <Input
                      value={s.nome}
                      onChange={(e) =>
                        setSkills((l) =>
                          l.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)),
                        )
                      }
                    />
                  </Field>
                  <Field label="O que faz" className="comp-new-wide">
                    <TextArea
                      rows={2}
                      value={s.texto}
                      onChange={(e) =>
                        setSkills((l) =>
                          l.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)),
                        )
                      }
                    />
                  </Field>
                  <div className="comp-new-skill-foot">
                    <label className="comp-new-check">
                      <input
                        type="checkbox"
                        checked={s.passiva}
                        onChange={(e) =>
                          setSkills((l) =>
                            l.map((x, j) => (j === i ? { ...x, passiva: e.target.checked } : x)),
                          )
                        }
                      />
                      Passiva
                    </label>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="trash"
                      aria-label={`Tirar a ${i + 1}ª da lista`}
                      onClick={() => setSkills((l) => l.filter((_, j) => j !== i))}
                    />
                  </div>
                </div>
              ))}
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="plus"
                  onClick={() => setSkills((l) => [...l, { nome: '', texto: '', passiva: false }])}
                >
                  Adicionar habilidade
                </Button>
              </div>
            </fieldset>
          </>
        )}

        {long('descricao', 'Descrição')}
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <label className="comp-new-check comp-new-hidden">
        <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
        Adicionar oculta (só o mestre vê até revelar)
      </label>
      <div className="comp-new-actions">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" icon="check" disabled={busy}>
          {busy ? 'Salvando…' : 'Salvar no compêndio'}
        </Button>
      </div>
    </form>
  );
}
