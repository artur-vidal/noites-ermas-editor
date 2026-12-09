import { useEffect, useState } from 'react';
import { useAuth } from '../../app/auth/context';
import { countCompendium, importCompendium, parseImportFile } from './compendium';
import { CompendiumBrowser } from './CompendiumBrowser';
import './compendium.css';

/** Everyone: browse the compendium. GM: import the file built from the books. */
export function CompendiumPage() {
  const isGm = useAuth().profile?.role === 'gm';
  const [count, setCount] = useState<number | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    void countCompendium().then(setCount);
  }, [reloads]);

  return (
    <>
      <header>
        <h1 className="page-title">Compêndio</h1>
        <p className="hint">
          Magias, equipamentos, itens, Personas e Sombras do livro e do Oceano das Almas.
          {count !== null && ` ${count} entradas.`}
        </p>
      </header>
      <section className="card">
        <CompendiumBrowser
          key={reloads}
          kinds={['magia', 'arma', 'armadura', 'acessorio', 'item', 'persona']}
        />
      </section>
      {isGm && <ImportCard onDone={() => setReloads((n) => n + 1)} />}
    </>
  );
}

function ImportCard({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setBusy(true);
    setError(null);
    try {
      const entries = parseImportFile(await file.text());
      const n = await importCompendium(entries, (done) =>
        setStatus(`Enviando… ${done}/${entries.length}`),
      );
      setStatus(`${n} entradas importadas (as existentes foram atualizadas).`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2 className="card-title">Importar compêndio</h2>
      <p className="hint">
        O conteúdo dos livros não fica no código do site (o repositório é público). Gere o arquivo
        no seu PC com <code>python private/compendium/build.py</code> e escolha{' '}
        <code>private/compendium/compendium.json</code> aqui. Importar de novo atualiza as entradas.
      </p>
      <label className="btn-ghost comp-file">
        {busy ? 'Importando…' : 'Escolher arquivo JSON'}
        <input
          type="file"
          accept="application/json,.json"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void load(f);
          }}
        />
      </label>
      {status && (
        <p className="form-notice" role="status">
          {status}
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
    </section>
  );
}
