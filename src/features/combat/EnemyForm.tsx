import { useState, type FormEvent } from 'react';
import { Button, Icon } from '../../ui';
import { supabase } from '../../lib/supabase';
import { useGameLists } from '../campaign/gameListsContext';
import { CompendiumPicker } from '../compendium/CompendiumPicker';
import type { CompendiumEntry } from '../compendium/compendium';
import { useNpcSheets } from '../npcSheets/npcSheets';
import type { EnemySheet } from './combat';
import { enemyFromNpcSheet } from './npcEnemy';
import type { NewEnemy } from './useCombatActions';

/**
 * "Adicionar inimigos", in the side panel: by hand, from the bestiary, or as copies of one of
 * the GM's NPC sheets. `onClose` (when given) puts the panel back on the selected combatant.
 */
export function EnemyForm({
  busy,
  onAdd,
  onClose,
}: {
  busy: boolean;
  onAdd: (e: NewEnemy) => void;
  onClose?: () => void;
}) {
  const [name, setName] = useState('');
  const [hp, setHp] = useState('');
  const [agi, setAgi] = useState('');
  const [nivel, setNivel] = useState('');
  const [count, setCount] = useState('1');
  const [hidden, setHidden] = useState(false);
  const [ficha, setFicha] = useState<EnemySheet | undefined>(undefined);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const { sheets } = useNpcSheets();
  const { statuses } = useGameLists();
  const num = (s: string) => (s.trim() === '' ? null : Number(s));

  /** Fills the form from one of the GM's NPC sheets (a template: every copy is independent). */
  async function fromNpcSheet(id: string) {
    if (!id || !supabase) return;
    setLoadingSheet(true);
    setSheetError(null);
    const { data, error } = await supabase
      .from('characters')
      .select('id, name, data')
      .eq('id', id)
      .single();
    setLoadingSheet(false);
    if (error || !data) {
      setSheetError(error?.message ?? 'Ficha não encontrada');
      return;
    }
    const e = enemyFromNpcSheet(data as { id: string; name: string; data: unknown }, statuses);
    setName(e.name);
    setHp(String(e.hp));
    setAgi(String(e.agi));
    setNivel(String(e.nivel));
    setFicha(e.ficha);
  }

  function fromBestiary(e: CompendiumEntry) {
    if (e.kind !== 'persona') return;
    const d = e.dados;
    setName(e.nome);
    setHp(d.pv !== undefined ? String(d.pv) : '');
    setAgi(d.atributos?.AGI !== undefined ? String(d.atributos.AGI) : '');
    setNivel(d.nivel !== undefined ? String(d.nivel) : '');
    setFicha({
      tipos: d.tipos ?? [],
      resistencias: d.resistencias ?? {},
      atributos: (d.atributos ?? {}) as Record<string, number>,
      habilidades: (d.habilidades ?? []).map((h) => ({ nome: h.nome, texto: h.texto })),
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd({
      name,
      count: Math.max(1, Math.min(10, num(count) ?? 1)),
      hp: num(hp),
      agi: num(agi) ?? 0,
      nivel: num(nivel),
      hidden,
      ficha,
    });
    setName('');
    setFicha(undefined);
  }

  const digits = (set: (s: string) => void) => (e: { target: { value: string } }) =>
    set(e.target.value.replace(/[^\d]/g, ''));

  return (
    <aside className="ct-panel" aria-label="Adicionar inimigos">
      <header className="ct-p-head">
        <div>
          <p className="ct-p-eyebrow">Novo na luta</p>
          <h2 className="ct-p-title">Adicionar inimigos</h2>
        </div>
        {onClose && (
          <button type="button" className="ct-icon-btn" aria-label="Fechar" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        )}
      </header>
      <div className="ct-src">
        <CompendiumPicker
          kinds={['persona']}
          label="Do bestiário"
          title="Sombra do bestiário"
          pickLabel="Usar"
          closeOnPick
          onPick={fromBestiary}
        />
        {sheets && sheets.length > 0 && (
          <select
            className="ct-src-npc"
            aria-label="Da ficha de NPC"
            value=""
            disabled={loadingSheet}
            onChange={(e) => void fromNpcSheet(e.target.value)}
          >
            <option value="">{loadingSheet ? 'Carregando…' : 'Da ficha de NPC…'}</option>
            {sheets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {sheetError && <p className="form-error">{sheetError}</p>}
      {ficha?.fichaNpc ? (
        <p className="ct-from">
          Da ficha de NPC: cada cópia começa com o PV cheio e tem PV e condições próprios; a ficha
          não muda.
        </p>
      ) : (
        ficha && (
          <p className="ct-from">
            Do bestiário: {ficha.tipos.join(', ') || 'sem Tipos'} · {ficha.habilidades.length}{' '}
            habilidade(s).
          </p>
        )
      )}
      <form className="combat-enemy-form ct-form" onSubmit={submit}>
        <label className="ct-fl is-wide">
          Nome
          <input value={name} maxLength={70} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="ct-fl">
          PV
          <input inputMode="numeric" value={hp} onChange={digits(setHp)} />
        </label>
        <label className="ct-fl">
          AGI
          <input inputMode="numeric" value={agi} onChange={digits(setAgi)} />
        </label>
        <label className="ct-fl">
          Nível
          <input inputMode="numeric" value={nivel} onChange={digits(setNivel)} />
        </label>
        <label className="ct-fl">
          Quantos
          <input inputMode="numeric" value={count} onChange={digits(setCount)} />
        </label>
        <label className="ct-check is-wide">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          Oculto dos jogadores
        </label>
        <div className="ct-btns is-wide">
          <Button type="submit" icon="plus" disabled={busy || !name.trim()}>
            Adicionar
          </Button>
          {onClose && (
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
          )}
        </div>
      </form>
    </aside>
  );
}
