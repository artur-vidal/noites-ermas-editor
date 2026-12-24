import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { supabase } from '../../lib/supabase';
import { Button, Card, Loading, SkeletonRows, Tip } from '../../ui';
import { cx } from '../../ui/cx';
import {
  BUCKET_LABEL,
  DB_LIMIT,
  formatBytes,
  loadUsage,
  STORAGE_LIMIT,
  TABLE_LABEL,
  usageLevel,
  type UsageLevel,
  type UsageReport,
} from './usage';
import './usage.css';

const LEVEL_TEXT: Record<UsageLevel, string> = {
  ok: 'Com folga.',
  watch: 'Acima de 70%: vale apagar o que não se usa.',
  near: 'Perto do limite: libere espaço antes de enviar mais.',
};

/** The project's address on the Supabase dashboard (traffic lives there). */
function dashboardUrl(): string | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const ref = url ? /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(url)?.[1] : undefined;
  return ref ? `https://supabase.com/dashboard/project/${ref}/usage` : null;
}

/**
 * GM: how much of the free plan the campaign uses (database and stored files), what takes the
 * most room, and where to clean up before a limit is reached.
 */
export function UsagePage() {
  const [report, setReport] = useState<UsageReport | null>(null);
  const [titles, setTitles] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [r, media] = await Promise.all([
        loadUsage(),
        supabase?.from('media_assets').select('storage_path, title'),
      ]);
      setReport(r);
      setTitles(
        new Map(
          ((media?.data ?? []) as { storage_path: string; title: string }[]).map((m) => [
            m.storage_path,
            m.title,
          ]),
        ),
      );
      setAt(new Date());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    // Loading on mount is the point of this effect; the state it sets comes from the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const stored = report?.buckets.reduce((a, b) => a + b.bytes, 0) ?? 0;
  const dashboard = dashboardUrl();

  return (
    <>
      <header className="page-head">
        <h1 className="page-title page-title-tip">
          Consumo
          <Tip label="Ajuda: sobre esta página">
            Quanto a campanha ocupa do plano gratuito do Supabase: o banco de dados e os arquivos
            guardados. Os números vêm direto do servidor.
          </Tip>
        </h1>
        <div className="usage-refresh">
          {at && (
            <span className="small usage-at">
              às {at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void load()}>
            {busy ? 'Atualizando…' : 'Atualizar'}
          </Button>
        </div>
      </header>

      {error && <p className="form-error">{error}</p>}

      {!report ? (
        !error && (
          <Loading>
            <SkeletonRows rows={4} />
          </Loading>
        )
      ) : (
        <div className="usage">
          <div className="usage-totals">
            <Total
              title="Banco de dados"
              used={report.database_bytes}
              limit={DB_LIMIT}
              hint="Fichas, histórico, rolagens, compêndio e tudo que não é arquivo."
            />
            <Total
              title="Arquivos"
              used={stored}
              limit={STORAGE_LIMIT}
              hint="Mídias, imagens das fichas, dos NPCs e dos handouts."
            />
          </div>

          <Card title="Arquivos por pasta">
            <table className="usage-table">
              <thead>
                <tr>
                  <th scope="col">Pasta</th>
                  <th scope="col" className="num">
                    Arquivos
                  </th>
                  <th scope="col" className="num">
                    Tamanho
                  </th>
                  <th scope="col" className="num">
                    Máx. por arquivo
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.buckets.map((b) => (
                  <tr key={b.id}>
                    <th scope="row">{BUCKET_LABEL[b.id] ?? b.id}</th>
                    <td className="num">{b.files.toLocaleString('pt-BR')}</td>
                    <td className="num">{formatBytes(b.bytes)}</td>
                    <td className="num">{b.file_limit ? formatBytes(b.file_limit) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <div className="usage-pair">
            <Card title="Maiores arquivos">
              {report.largest_files.length === 0 ? (
                <p className="hint">Nenhum arquivo guardado.</p>
              ) : (
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th scope="col">Arquivo</th>
                      <th scope="col" className="num">
                        Tamanho
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.largest_files.map((f) => {
                      const title = titles.get(f.name) ?? f.name.split('/').pop();
                      return (
                        <tr key={`${f.bucket}/${f.name}`}>
                          <th scope="row">
                            <span className="usage-file" title={title}>
                              {title}
                            </span>
                            <span className="small usage-sub">
                              {BUCKET_LABEL[f.bucket] ?? f.bucket}
                              {f.bucket === 'media' && !titles.has(f.name) && (
                                <span className="usage-orphan"> · fora da biblioteca</span>
                              )}
                            </span>
                          </th>
                          <td className="num">{formatBytes(f.bytes)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </Card>

            <Card title="Maiores tabelas">
              <table className="usage-table">
                <thead>
                  <tr>
                    <th scope="col">Tabela</th>
                    <th scope="col" className="num">
                      Linhas
                    </th>
                    <th scope="col" className="num">
                      Tamanho
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.tables.map((t) => {
                    const key = `${t.schema}.${t.name}`;
                    return (
                      <tr key={key}>
                        <th scope="row">
                          <span className="usage-file" title={TABLE_LABEL[key] ?? t.name}>
                            {TABLE_LABEL[key] ?? t.name}
                          </span>
                          <span className="small usage-sub data" title={key}>
                            {key}
                          </span>
                        </th>
                        <td className="num">≈ {t.rows.toLocaleString('pt-BR')}</td>
                        <td className="num">{formatBytes(t.bytes)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          </div>

          <p className="hint usage-foot">
            Para liberar espaço: apague mídias e handouts que não usa mais (o arquivo some junto). O
            tráfego do mês (5 GB no plano gratuito) não aparece aqui
            {dashboard ? (
              <>
                :{' '}
                <a href={dashboard} target="_blank" rel="noreferrer">
                  veja no painel do Supabase
                </a>
                .
              </>
            ) : (
              '; veja no painel do Supabase.'
            )}
          </p>
        </div>
      )}
    </>
  );
}

function Total({
  title,
  used,
  limit,
  hint,
}: {
  title: string;
  used: number;
  limit: number;
  hint: string;
}) {
  const level = usageLevel(used, limit);
  const pct = Math.min(1, used / limit);
  return (
    <Card title={title} className={cx('usage-total', `is-${level}`)}>
      <p className="usage-amount">
        <strong>{formatBytes(used)}</strong>
        <span className="small"> de {formatBytes(limit)}</span>
        <span className="usage-pct">{Math.round((used / limit) * 100)}%</span>
      </p>
      <div
        className="usage-bar"
        role="meter"
        aria-label={`${title}: uso`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct * 100)}
        style={{ '--pct': pct } as CSSProperties}
      >
        <span className="usage-fill" />
      </div>
      <p className="small usage-level">{LEVEL_TEXT[level]}</p>
      <p className="hint">{hint}</p>
    </Card>
  );
}
