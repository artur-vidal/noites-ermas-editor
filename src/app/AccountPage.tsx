import { useState, type FormEvent, type MouseEvent } from 'react';
import { supabase } from '../lib/supabase';
import { MIN_PASSWORD_LENGTH } from '../lib/username';
import { Button, Card, Field, Icon, Input, Note } from '../ui';
import { switchTheme } from '../ui/motion';
import { resolveTheme, storedTheme, type Theme } from '../ui/theme';
import { useAuth } from './auth/context';
import './account.css';

const THEMES: { id: Theme; name: string; icon: 'moon' | 'sun'; text: string }[] = [
  { id: 'dark', name: 'Noite', icon: 'moon', text: 'Papel escuro sob a luz dos vagalumes.' },
  { id: 'light', name: 'Dia', icon: 'sun', text: 'Papel claro, tinta escura.' },
];

export function AccountPage() {
  const { profile, preferences, savePreferences } = useAuth();
  const [theme, setThemeState] = useState<Theme>(resolveTheme(storedTheme()));
  const [prefNote, setPrefNote] = useState<{ ok: boolean; text: string } | null>(null);
  // Shown at once; the account catches up when the save returns.
  const [collapsedLocal, setCollapsedLocal] = useState<boolean | null>(null);
  const collapsed = collapsedLocal ?? preferences?.sidebarCollapsed ?? false;

  async function chooseTheme(next: Theme, e: MouseEvent) {
    if (next === theme) return;
    setThemeState(next);
    // The new theme grows from the button, like turning on a lamp.
    void switchTheme(next, { x: e.clientX, y: e.clientY });
    const err = await savePreferences({ theme: next });
    setPrefNote(err ? { ok: false, text: err } : { ok: true, text: 'tema salvo na conta' });
  }

  async function chooseCollapsed(on: boolean) {
    setCollapsedLocal(on);
    const err = await savePreferences({ sidebarCollapsed: on });
    setPrefNote(err ? { ok: false, text: err } : { ok: true, text: 'preferência salva' });
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">
            {profile?.username}
            {profile?.role === 'gm' && ' · mestre'}
          </p>
          <h1 className="page-title">Minha conta</h1>
        </div>
      </header>

      <div className="account-grid">
        <Card title="Aparência" eyebrow="Vale em qualquer aparelho em que você entrar">
          <div className="theme-choices" role="radiogroup" aria-label="Tema">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={theme === t.id}
                className={`theme-choice theme-choice-${t.id} ${theme === t.id ? 'is-on' : ''}`}
                onClick={(e) => void chooseTheme(t.id, e)}
              >
                <span className="theme-swatch" data-theme={t.id} aria-hidden="true">
                  <Icon name={t.icon} size={22} />
                </span>
                <span className="theme-text">
                  <span className="title">{t.name}</span>
                  <span className="small">{t.text}</span>
                </span>
              </button>
            ))}
          </div>
          <label className="check account-check">
            <input
              type="checkbox"
              checked={collapsed}
              onChange={(e) => void chooseCollapsed(e.target.checked)}
            />
            Começar com o menu recolhido
          </label>
          {prefNote && (
            <Note tone={prefNote.ok ? 'glow' : 'ember'} write key={prefNote.text}>
              {prefNote.text}
            </Note>
          )}
        </Card>

        <PasswordCard />
      </div>
    </>
  );
}

function PasswordCard() {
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
    <Card title="Trocar senha">
      <form className="account-form" onSubmit={onSubmit}>
        <Field label="Nova senha" hint={`Pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`}>
          <Input
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <Field label="Confirmar senha" error={error ?? undefined}>
          <Input
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </Field>
        {notice && (
          <Note tone="glow" write>
            {notice}
          </Note>
        )}
        <div>
          <Button type="submit" disabled={busy}>
            Salvar nova senha
          </Button>
        </div>
      </form>
    </Card>
  );
}
