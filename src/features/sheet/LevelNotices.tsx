import { Button, Card, Icon } from '../../ui';
import { useSheetActions } from './context';
import { levelGains, type Derived } from './derived';

/**
 * Shown after the level goes up (automatically from EXP): what each new level grants.
 * "Entendi" remembers the level so the notice doesn't come back.
 */
export function LevelUpNotice({ d, seen }: { d: Derived; seen: number | null }) {
  const { set } = useSheetActions();
  const from = seen ?? 1;
  if (d.level <= from) return null;

  const levels = Array.from({ length: d.level - from }, (_, i) => from + i + 1);
  const total = levels.reduce(
    (acc, l) => {
      const g = levelGains(l);
      if (g) {
        acc.social += g.social;
        acc.combat += g.combat;
        acc.feats += g.feat ? 1 : 0;
      }
      return acc;
    },
    { social: 0, combat: 0, feats: 0 },
  );

  return (
    <div role="status" aria-label="Subida de nível">
      <Card
        tone="lit"
        eyebrow="Subida de nível · você ganhou"
        title={levels.length === 1 ? `Nível ${d.level}!` : `Níveis ${from + 1}–${d.level}!`}
      >
        <ul className="gains">
          <li>
            <strong>+{total.social}</strong> ponto(s) de Habilidade Social
          </li>
          {total.combat > 0 && (
            <li>
              <strong>+{total.combat}</strong> ponto(s) de Habilidade de Combate (lembre de
              recalcular PV se for em VIT; isso é automático)
            </li>
          )}
          {total.feats > 0 && (
            <li>
              <strong>{total.feats}</strong> Talento(s) — escolha em Informações → Progresso
            </li>
          )}
          {d.classe.def?.key === 'desconvidado' ? (
            <li>
              <strong>+{levels.length}</strong> nível(is) para cada Persona Inicial
            </li>
          ) : (
            <li>
              <strong>+{levels.length}</strong> nível(is) para distribuir entre suas Personas
            </li>
          )}
          {d.classe.def?.key === 'sombra' && (
            <li>
              <strong>+{total.social}</strong> PM de Sombra (Mente Moldável)
            </li>
          )}
        </ul>
        <div>
          <Button icon="check" onClick={() => set(['ficha', 'nivelVisto'], d.level)}>
            Entendi
          </Button>
        </div>
      </Card>
    </div>
  );
}

/** Rule reminders (never blocking). */
export function RuleWarnings({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;
  return (
    <section className="sheet-warnings" aria-label="Avisos de regra">
      <Icon name="alert" size={20} />
      <ul className="warn-list">
        {warnings.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </section>
  );
}
