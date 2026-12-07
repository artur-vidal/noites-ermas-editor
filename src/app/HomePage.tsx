import { isSupabaseConfigured } from '../lib/env';

export function HomePage() {
  return (
    <section className="card">
      <div>
        <h1 className="card-title">Noites Ermas</h1>
        <p className="hint">Editor de fichas em tempo real — em construção.</p>
      </div>
      <p>
        Servidor:{' '}
        <strong className={isSupabaseConfigured ? 'status-on' : 'status-off'}>
          {isSupabaseConfigured ? 'configurado' : 'não configurado'}
        </strong>
      </p>
    </section>
  );
}
