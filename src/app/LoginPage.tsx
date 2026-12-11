import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import { isSupabaseConfigured } from '../lib/env';
import { Button, Card, Field, Icon, Input } from '../ui';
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
      <div className="login-brand">
        <p className="note login-sub">noites ermas</p>
        <div className="login-name">
          <span className="login-mark">
            <Icon name="firefly" size={56} />
          </span>
          <h1 className="display-xl login-title">Vagalumes</h1>
        </div>
      </div>

      <Card title="Entrar" className="login-card">
        <form className="login-form" onSubmit={onSubmit}>
          {!isSupabaseConfigured && (
            <p className="login-error" role="alert">
              Servidor não configurado.
            </p>
          )}
          <Field label="Usuário">
            <Input
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </Field>
          <Field label="Senha">
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          <div className="login-foot">
            <span className="small login-muted">Peça ao mestre para criar sua conta.</span>
            <Button type="submit" disabled={busy || !isSupabaseConfigured}>
              {busy ? 'Entrando…' : 'Entrar'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
