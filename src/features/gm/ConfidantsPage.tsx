import { Tip } from '../../ui';
import { ConfidantsCard } from '../campaign/ConfidantsCard';
import '../sheet/sheet.css';

/** GM page for the party-wide confidants (shown read-only on every sheet). */
export function ConfidantsPage() {
  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Vínculos do grupo</p>
          <h1 className="page-title page-title-tip">
            Confidentes
            <Tip label="Ajuda: sobre esta página">
              Compartilhados por todas as fichas. Os jogadores veem em Vínculos.
            </Tip>
          </h1>
        </div>
      </header>
      <ConfidantsCard editable />
    </>
  );
}
