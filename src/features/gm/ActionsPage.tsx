import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useGameLists } from '../campaign/gameListsContext';
import { resetPatches, type ResetEvent } from '../sheet/classUses';
import { derive } from '../sheet/derived';
import { normalizeSheet } from '../sheet/schema';

const EVENTS: { event: ResetEvent; titulo: string; descricao: string }[] = [
  {
    event: 'combate',
    titulo: 'Fim de combate',
    descricao:
      'Recupera os poderes “por combate” de todos (Overclock, Cognição Receptiva, Aegis…).',
  },
  {
    event: 'dia',
    titulo: 'Novo dia',
    descricao:
      'Recupera poderes “por dia” e “por combate”, zera reservas diárias (PMA, Pontos de Recuperação) e recarrega as Cargas de Sorte (= SOR).',
  },
];

/** GM: party-wide resets applied to every sheet through patch_character (so they're logged). */
export function ActionsPage() {
  const { statuses } = useGameLists();
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function run(event: ResetEvent, titulo: string) {
    if (!supabase || !window.confirm(`${titulo}: aplicar a todas as fichas?`)) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: err } = await supabase.from('characters').select('id, name, data');
      if (err) throw new Error(err.message);
      const lines: string[] = [];
      for (const row of data ?? []) {
        const sheet = normalizeSheet(row.data);
        const patches = resetPatches(sheet, event, derive(sheet, statuses));
        if (patches.length === 0) continue;
        const { error: pErr } = await supabase.rpc('patch_character', {
          p_id: row.id,
          p_patches: patches,
        });
        lines.push(
          pErr ? `${row.name}: erro — ${pErr.message}` : `${row.name}: ${patches.length} ajuste(s)`,
        );
      }
      setLog([
        `${titulo} — ${new Date().toLocaleTimeString('pt-BR')}`,
        ...(lines.length ? lines : ['Nada para ajustar.']),
      ]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header>
        <h1 className="page-title">Ações</h1>
        <p className="hint">
          Ações que valem para o grupo inteiro. Ficam registradas no histórico das fichas.
        </p>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="cols">
        {EVENTS.map((e) => (
          <section key={e.event} className="card" style={{ flex: '1 1 300px' }}>
            <div>
              <h2 className="card-title">{e.titulo}</h2>
              <p className="hint">{e.descricao}</p>
            </div>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void run(e.event, e.titulo)}
            >
              {e.titulo}
            </button>
          </section>
        ))}
      </div>
      {log.length > 0 && (
        <section className="card" aria-label="Resultado">
          <ul className="plain-list">
            {log.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
