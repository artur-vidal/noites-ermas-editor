import { useEffect, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import { Button, Tip } from '../../ui';
import {
  countCompendium,
  importCompendium,
  parseImportFile,
  type CompendiumKind,
} from './compendium';
import { CompendiumBrowser } from './CompendiumBrowser';
import './compendium.css';

const KINDS: CompendiumKind[] = ['magia', 'arma', 'armadura', 'acessorio', 'item', 'persona'];

/** Everyone: browse the compendium. GM: import the file built from the books. */
export function CompendiumPage() {
  const isGm = useAuth().profile?.role === 'gm';
  const [counts, setCounts] = useState<Partial<Record<CompendiumKind, number>>>({});
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void Promise.all(KINDS.map((k) => countCompendium(k))).then((n) => {
      if (!cancelled) setCounts(Object.fromEntries(KINDS.map((k, i) => [k, n[i]])));
    });
    return () => {
      cancelled = true;
    };
  }, [reloads]);

  return (
    <>
      <CompendiumBrowser
        key={reloads}
        layout="page"
        kinds={KINDS}
        counts={counts}
        heading={
          <div>
            <p className="eyebrow page-eyebrow">Livro Base e Oceano das Almas</p>
            <h1 className="page-title">Compêndio</h1>
          </div>
        }
      />
      {isGm && <ImportCard onDone={() => setReloads((n) => n + 1)} />}
    </>
  );
}

function ImportCard({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(true);
  const [file, setFile] = useState<File | null>(null);

  async function load(file: File) {
    setBusy(true);
    setError(null);
    try {
      const entries = parseImportFile(await file.text());
      const { saved, removed } = await importCompendium(
        entries,
        (done) => setStatus(`Enviando… ${done}/${entries.length}`),
        replace,
      );
      setStatus(
        `${saved} entradas importadas (as existentes foram atualizadas)` +
          (removed ? `; ${removed} que não estavam no arquivo foram apagadas.` : '.'),
      );
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="comp-import" aria-label="Importar compêndio">
      <span className="eyebrow comp-import-title">
        Importar
        <Tip label="Ajuda: arquivo do compêndio">
          Escolha o arquivo JSON do compêndio. Importar de novo atualiza as entradas que já existem.
          Com “Substituir tudo”, as entradas que não estão no arquivo são apagadas.
        </Tip>
      </span>
      <input
        className="vg-file comp-import-file"
        type="file"
        accept="application/json,.json"
        aria-label="Arquivo do compêndio"
        disabled={busy}
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={replace}
          disabled={busy}
          onChange={(e) => setReplace(e.target.checked)}
        />
        Substituir tudo
      </label>
      <Button
        variant="secondary"
        size="sm"
        icon="backup"
        disabled={busy || !file}
        onClick={() => file && void load(file)}
      >
        {busy ? 'Importando…' : 'Importar'}
      </Button>
      {status && (
        <span className="comp-import-status" role="status">
          {status}
        </span>
      )}
      {error && <p className="form-error">{error}</p>}
    </section>
  );
}
