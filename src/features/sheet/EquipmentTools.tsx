import { Icon } from '../../ui';
import { CompendiumPicker } from '../compendium/CompendiumPicker';
import { toAccessory, toArmor, toWeapon } from '../compendium/compendium';
import { useDiceActions, useDiceReady } from '../dice/diceContext';
import { formatTerms } from '../../rules/dice';
import { useDerived, useSheet, useSheetActions } from './context';

/**
 * Above the equipment fields: pick from the compendium, roll the weapon's damage, and what
 * the equipment is applying to the sheet.
 */
export function EquipmentTools() {
  const { set } = useSheetActions();
  const sheet = useSheet();
  const d = useDerived();
  const dice = useDiceActions();
  const canRoll = useDiceReady();
  const arma = sheet.ficha.equipamento.arma;
  const armorPart = d.reducaoDanoParts.find((p) => p.source.startsWith('Armadura'));
  const applied = d.equipamento.flatMap(({ fonte, bonus }) => {
    const bits = [
      ...Object.entries(bonus.attr).map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${k}`),
      ...Object.entries(bonus.social).map(([k, v]) => `${v > 0 ? '+' : ''}${v} pts. ${k}`),
      bonus.pv && `${bonus.pv > 0 ? '+' : ''}${bonus.pv} PV máx.`,
      bonus.energia && `${bonus.energia > 0 ? '+' : ''}${bonus.energia} Energia máx.`,
      bonus.movimento && `+${bonus.movimento} movimento`,
      bonus.rd && `${bonus.rd > 0 ? '+' : ''}${bonus.rd} RD`,
    ].filter(Boolean);
    return bits.length ? [`${fonte.split(': ')[1]}: ${bits.join(', ')}`] : [];
  });

  return (
    <div className="stack equip-tools">
      <div className="comp-actions">
        <CompendiumPicker
          kinds={['arma']}
          label="Arma"
          title="Equipar arma do compêndio"
          pickLabel="Equipar"
          closeOnPick
          onPick={(e) => e.kind === 'arma' && set(['ficha', 'equipamento', 'arma'], toWeapon(e))}
        />
        <CompendiumPicker
          kinds={['armadura']}
          label="Armadura"
          title="Vestir armadura do compêndio"
          pickLabel="Vestir"
          closeOnPick
          onPick={(e) =>
            e.kind === 'armadura' && set(['ficha', 'equipamento', 'armadura'], toArmor(e))
          }
        />
        <CompendiumPicker
          kinds={['acessorio']}
          label="Acessório"
          title="Usar acessório do compêndio"
          pickLabel="Usar"
          closeOnPick
          onPick={(e) =>
            e.kind === 'acessorio' && set(['ficha', 'equipamento', 'acessorio'], toAccessory(e))
          }
        />
        {d.danoArma && (
          <button
            type="button"
            className="vg-btn vg-btn-secondary vg-btn-sm"
            disabled={!canRoll}
            aria-label={`Rolar dano: ${formatTerms(d.danoArma.terms, d.danoArma.modifier)}`}
            onClick={() => {
              dice.setOpen(true);
              void dice.roll({
                kind: 'dano',
                label: `Dano: ${arma.nome || 'arma'}`,
                terms: d.danoArma!.terms,
                modifier: d.danoArma!.modifier,
                meta: { expr: arma.dano },
              });
            }}
          >
            <Icon name="dice" size={16} />
            Dano {formatTerms(d.danoArma.terms, d.danoArma.modifier)}
          </button>
        )}
      </div>
      {(armorPart || applied.length > 0) && (
        <p className="hint">
          {armorPart && (
            <>
              Armadura: <strong>{armorPart.value}</strong> de redução de dano (Físico, Fogo, Gelo,
              Vento e Raio).{' '}
            </>
          )}
          {applied.length > 0 && <>Aplicado à ficha: {applied.join(' · ').replace(/\.$/, '')}.</>}
        </p>
      )}
    </div>
  );
}
