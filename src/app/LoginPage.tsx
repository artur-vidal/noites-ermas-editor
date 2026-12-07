import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import { isSupabaseConfigured } from '../lib/env';
import { useAuth } from './auth/context';
import './login.css';

export function LoginPage() {
  const { session, loading, signIn } = useAuth();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && session) {
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={from} replace />;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(await signIn(username, password));
    setBusy(false);
  }

  return (
    <div className="login">
      <form className="card login-card" onSubmit={onSubmit}>
        <div>
          <span className="login-brand">Vagalumes</span>
          <p className="hint">Noites Ermas · Grimório do Coração</p>
        </div>
        {!isSupabaseConfigured && <p className="form-error">Servidor não configurado.</p>}
        <div>
          <label className="label" htmlFor="username">
            Usuário
          </label>
          <input
            id="username"
            className="input"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Senha
          </label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn" type="submit" disabled={busy || !isSupabaseConfigured}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="hint">Sem conta? Peça ao mestre.</p>
      </form>
    </div>
  );
}
