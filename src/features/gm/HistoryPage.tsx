import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { supabase } from '../../lib/supabase';
import { pathLabel, valueLabel } from './historyLabels';
import { sheetHref } from '../sheet/sheetRoute';
import { Button, EmptyState, Loading, Note, SkeletonRows, Tip, useConfirm } from '../../ui';

const WHEN = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

interface LogRow {
  id: number;
  user_id: string | null;
  path: string[];
  old_value: unknown;
  new_value: unknown;
  at: string;
}

const PAGE = 100;

/** GM: every change made to one sheet, newest first, with "Restaurar". */
export function HistoryPage() {
  const confirm = useConfirm();
  const { id } = useParams();
  const [rows, setRows] = useState<LogRow[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [character, setCharacter] = useState('');
  const [npcSheet, setNpcSheet] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const client = supabase;
    if (!client || !id) return;
    const [log, profs, ch] = await Promise.all([
      client
        .from('character_log')
        .select('id, user_id, path, old_value, new_value, at')
        .eq('character_id', id)
        .order('at', { ascending: false })
        .order('id', { ascending: false })
        .limit(limit),
      client.from('profiles').select('id, username, display_name'),
      client.from('characters').select('name, kind').eq('id', id).single(),
    ]);
    if (log.error) {
      setError(log.error.message);
      return;
    }
    setRows(log.data as LogRow[]);
    setNames(
      Object.fromEntries(
        ((profs.data ?? []) as { id: string; username: string; display_name: string }[]).map(
          (p) => [p.id, p.display_name || p.username],
        ),
      ),
    );
    const row = ch.data as { name: string; kind: string } | null;
    setCharacter(row?.name ?? '');
    setNpcSheet(row?.kind === 'npc');
  }, [id, limit]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function restore(row: LogRow) {
    if (!supabase || !id) return;
    const label = pathLabel(row.path);
    const ok = await confirm({
      title: `Desfazer "${label}"?`,
      body: `Volta para "${valueLabel(row.old_value)}". A volta também fica registrada aqui.`,
      confirmLabel: 'Desfazer',
    });
    if (!ok) return;
    const { error: err } = await supabase.rpc('patch_character', {
      p_id: id,
      p_patches: [{ path: row.path, value: row.old_value ?? null }],
    });
    if (err) setError(err.message);
    else {
      setNotice(`"${label}" desfeito.`);
      await load();
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">
            {character ? (
              <Link to={sheetHref(id ?? '', 'ficha', npcSheet)}>{character}</Link>
            ) : (
              'Ficha'
            )}
          </p>
          <h1 className="page-title history-title">
            Histórico
            <Tip label="Ajuda: como ler o histórico">
              Mudanças mais recentes primeiro. Edições seguidas do mesmo campo aparecem juntas.
            </Tip>
          </h1>
        </div>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="history-notice" role="status">
          <Note tone="glow" write key={notice}>
            {notice}
          </Note>
        </p>
      )}
      <section className="card">
        {!rows ? (
          <Loading>
            <SkeletonRows rows={6} trail />
          </Loading>
        ) : rows.length === 0 ? (
          <EmptyState icon="history" title="Nenhuma edição registrada." />
        ) : (
          <table className="table history">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Quem</th>
                <th>Campo</th>
                <th>Antes</th>
                <th>Depois</th>
                <th aria-label="Ações" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="nowrap">{WHEN.format(new Date(r.at))}</td>
                  <td>{r.user_id ? (names[r.user_id] ?? '—') : '—'}</td>
                  <td>{pathLabel(r.path)}</td>
                  <td className="hist-old">{valueLabel(r.old_value)}</td>
                  <td>{valueLabel(r.new_value)}</td>
                  <td className="table-actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="history"
                      onClick={() => void restore(r)}
                    >
                      Desfazer
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && rows.length >= limit && (
          <div>
            <Button variant="secondary" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
              Carregar mais
            </Button>
          </div>
        )}
      </section>
    </>
  );
}
