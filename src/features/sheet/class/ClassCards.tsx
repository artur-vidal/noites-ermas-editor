import { useRef } from 'react';
import { RESET_LABEL, usesMax, type ClassDef } from '../../../rules/classes';
import { Button, Note, Tip } from '../../../ui';
import { useFlipChildren } from '../../../ui/motion';
import { useDerived, useSheetActions, useSheet } from '../context';
import { spendUsePatch, usesLeft } from '../classUses';
import { CheckboxField, NumberField, TextField } from '../fields';
import { emptyClassEntry, type ClassEntry } from '../schema';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

/**
 * Limited-use powers (a lit pip per use left; spending one dims it like a light going out)
 * and point pools (−/+).
 */
export function ClassUsesCard({ def }: { def: ClassDef }) {
  const sheet = useSheet();
  const { set } = useSheetActions();
  const d = useDerived();
  if (def.uses.length === 0 && def.pools.length === 0) return null;

  return (
    <section className="cls-block" aria-labelledby="cls-uses-title">
      <h3 id="cls-uses-title" className="eyebrow cls-block-title">
        Usos e reservas
        <Tip label="Ajuda: quando os usos voltam">
          “Por dia” e “por combate” voltam quando o mestre usa Novo dia / Fim de combate.
        </Tip>
      </h3>
      <ul className="cls-uses">
        {def.uses.map((u) => {
          const max = usesMax(u, d.level);
          const left = usesLeft(sheet, u, d.level);
          const apply = (delta: 1 | -1) => {
            const p = spendUsePatch(sheet, u, d.level, delta);
            set(p.path, p.value);
          };
          return (
            <li key={u.id} className="cls-use">
              <div className="cls-use-head">
                <h4>{u.nome}</h4>
                <Note>
                  {max}× {RESET_LABEL[u.reset]}
                </Note>
              </div>
              <p className="small sheet-muted">{u.resumo}</p>
              <div className="cls-use-foot">
                <span
                  className="pips"
                  role="img"
                  aria-label={`${u.nome}: ${left} de ${max} restantes`}
                >
                  {Array.from({ length: max }, (_, i) => (
                    <i key={i} className={i < left ? 'is-on' : ''} />
                  ))}
                </span>
                <span className="cls-spacer" />
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={left === max}
                  aria-label={`Devolver um uso de ${u.nome}`}
                  onClick={() => apply(-1)}
                >
                  Devolver
                </Button>
                <Button size="sm" disabled={left === 0} onClick={() => apply(1)}>
                  Usar
                </Button>
              </div>
            </li>
          );
        })}
        {def.pools.map((p) => {
          const path = ['ficha', 'classe', 'reservas', p.id];
          const value = sheet.ficha.classe.reservas[p.id] ?? 0;
          const max = p.max ? p.max(d.level) : null;
          return (
            <li key={p.id} className="cls-use">
              <div className="cls-use-head">
                <h4>{p.nome}</h4>
                {p.reset !== 'nunca' && <Note>zera {RESET_LABEL[p.reset]}</Note>}
              </div>
              <p className="small sheet-muted">{p.resumo}</p>
              <div className="cls-use-foot">
                <button
                  type="button"
                  className="step"
                  aria-label={`Gastar 1 de ${p.nome}`}
                  onClick={() => set(path, Math.max(0, value - 1))}
                >
                  −1
                </button>
                <NumberField path={path} srLabel={p.nome} inputClassName="input-sm" />
                {max !== null && <span className="vital-sep">/ {max}</span>}
                <button
                  type="button"
                  className="step"
                  aria-label={`Ganhar 1 de ${p.nome}`}
                  onClick={() => set(path, max === null ? value + 1 : Math.min(max, value + 1))}
                >
                  +1
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Reminders for powers without numbers to track. */
export function ClassInfoCard({ def }: { def: ClassDef }) {
  if (def.info.length === 0) return null;
  return (
    <section className="cls-block" aria-labelledby="cls-powers-title">
      <h3 id="cls-powers-title" className="eyebrow cls-block-title">
        Poderes da classe
      </h3>
      <dl className="cls-powers">
        {def.info.map((p) => (
          <div key={p.nome} className="cls-power">
            <dt>{p.nome}</dt>
            <dd>{p.resumo}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Editable list of named entries (spell cards, shards, pages, essences). `cards` shows each
 * entry as a small playing card (Cartas de Magia): lit when ready, dashed and crossed out
 * when used.
 */
export function ClassEntryList({
  path,
  items,
  nomeLabel,
  valorLabel,
  usadaLabel,
  addLabel,
  onAdd,
  cards = false,
}: {
  path: string[];
  items: ClassEntry[];
  nomeLabel: string;
  valorLabel?: string;
  usadaLabel?: string;
  addLabel: string;
  /** Custom add (e.g. paying a cost first). Defaults to adding an empty entry. */
  onAdd?: () => void;
  cards?: boolean;
}) {
  const { set } = useSheetActions();
  const listRef = useRef<HTMLDivElement>(null);
  useFlipChildren(listRef);
  const add = () => (onAdd ? onAdd() : set(path, [...items, emptyClassEntry()]));
  const remove = (i: number) =>
    set(
      path,
      items.filter((_, j) => j !== i),
    );

  if (cards) {
    return (
      <div ref={listRef} className="cls-cards">
        {items.map((it, i) => {
          const p = [...path, String(i)];
          const label = it.nome || `${nomeLabel} ${i + 1}`;
          return (
            <div key={it.id || i} className={`cls-card ${it.usada ? 'is-used' : ''}`}>
              <span className="cls-card-roman" aria-hidden="true">
                {ROMAN[it.valor ?? 0] ?? it.valor}
              </span>
              <span className="cls-card-state">{it.usada ? 'usada' : 'pronta'}</span>
              <TextField
                path={[...p, 'nome']}
                srLabel={`${nomeLabel} ${i + 1}`}
                placeholder={nomeLabel}
                className="cls-card-name"
              />
              <div className="cls-card-foot">
                {valorLabel && (
                  <NumberField
                    path={[...p, 'valor']}
                    srLabel={`${valorLabel}: ${label}`}
                    placeholder={valorLabel}
                    inputClassName="input-xs"
                  />
                )}
                {usadaLabel && <CheckboxField path={[...p, 'usada']} label={usadaLabel} />}
                <Button
                  variant="ghost"
                  size="sm"
                  icon="trash"
                  aria-label={`Remover ${label}`}
                  onClick={() => remove(i)}
                />
              </div>
            </div>
          );
        })}
        <button type="button" className="cls-card-add" onClick={add}>
          + {addLabel}
        </button>
      </div>
    );
  }

  return (
    <div className="cls-entries">
      {items.length === 0 && <Note tone="pencil">nada ainda</Note>}
      <div ref={listRef} className="cls-entry-list">
        {items.map((it, i) => {
          const p = [...path, String(i)];
          const label = it.nome || `${nomeLabel} ${i + 1}`;
          return (
            <div key={it.id || i} className={`cls-entry ${it.usada ? 'is-off' : ''}`}>
              <TextField
                path={[...p, 'nome']}
                srLabel={`${nomeLabel} ${i + 1}`}
                placeholder={nomeLabel}
              />
              {valorLabel && (
                <NumberField
                  path={[...p, 'valor']}
                  srLabel={`${valorLabel}: ${label}`}
                  placeholder={valorLabel}
                  inputClassName="input-sm"
                />
              )}
              <TextField path={[...p, 'nota']} srLabel={`Nota: ${label}`} placeholder="Nota" />
              {usadaLabel && <CheckboxField path={[...p, 'usada']} label={usadaLabel} />}
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                aria-label={`Remover ${label}`}
                onClick={() => remove(i)}
              />
            </div>
          );
        })}
      </div>
      <div>
        <Button variant="secondary" size="sm" icon="plus" onClick={add}>
          {addLabel}
        </Button>
      </div>
    </div>
  );
}
