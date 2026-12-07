import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { MIN_PASSWORD_LENGTH } from '../lib/username';
import { useAuth } from './auth/context';

export function AccountPage() {
  const { profile } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (password !== confirm) {
      setError('As senhas não coincidem.');
      return;
    }
    if (!supabase) return;
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setPassword('');
    setConfirm('');
    setNotice('Senha alterada.');
  }

  return (
    <>
      <header>
        <h1 className="page-title">Minha conta</h1>
        <p className="hint">
          Conectado como <strong>{profile?.username}</strong>
          {profile?.role === 'gm' && ' · Mestre'}
        </p>
      </header>

      <form className="card narrow" onSubmit={onSubmit}>
        <h2 className="card-title">Trocar senha</h2>
        <div>
          <label className="label" htmlFor="pw">
            Nova senha
          </label>
          <input
            id="pw"
            className="input"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="pw2">
            Confirmar senha
          </label>
          <input
            id="pw2"
            className="input"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {notice && <p className="form-notice">{notice}</p>}
        <button className="btn" type="submit" disabled={busy}>
          Salvar nova senha
        </button>
      </form>
    </>
  );
}
