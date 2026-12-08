import { ConfidantsCard } from '../campaign/ConfidantsCard';
import '../sheet/sheet.css';

/** GM page for the party-wide confidants (shown read-only on every sheet). */
export function ConfidantsPage() {
  return (
    <>
      <header>
        <h1 className="page-title">Confidentes</h1>
        <p className="hint">Compartilhados por todas as fichas. Os jogadores veem em Vínculos.</p>
      </header>
      <ConfidantsCard editable />
    </>
  );
}
