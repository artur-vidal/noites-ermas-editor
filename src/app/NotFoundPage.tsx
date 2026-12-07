import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="card">
      <h1 className="card-title">Página não encontrada</h1>
      <Link to="/">Voltar ao início</Link>
    </section>
  );
}
