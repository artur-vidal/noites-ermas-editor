import { Button, Loading, SkeletonRows, Tip } from '../../ui';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { isValidUsername, MIN_PASSWORD_LENGTH, normalizeUsername } from '../../lib/username';
import { useAuth } from '../../app/auth/context';
import { adminApi, type ManagedUser } from './adminApi';
import './players.css';

const WHEN = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function formatDate(iso: string | null): string {
  if (!iso) return 'nunca';
  return WHEN.format(new Date(iso));
}

export function PlayersPage() {
  const { profile } = useAuth();
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      adminApi
        .list()
        .then(setUsers)
        .catch((e: Error) => setError(e.message)),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    adminApi
      .list()
      .then((list) => !cancelled && setUsers(list))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(action: () => Promise<unknown>, success: string) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await action();
      setNotice(success);
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    const u = normalizeUsername(username);
    if (!isValidUsername(u)) {
      setError('Usuário: 3–32 letras minúsculas, números, ".", "_" ou "-".');
      return;
    }
    const ok = await run(
      () => adminApi.create(u, displayName.trim(), password),
      `Conta "${u}" criada, com uma ficha em branco. Passe a senha ao jogador.`,
    );
    if (ok) {
      setUsername('');
      setDisplayName('');
      setPassword('');
    }
  }

  async function onReset(user: ManagedUser) {
    const next = window.prompt(
      `Nova senha para "${user.username}" (mínimo ${MIN_PASSWORD_LENGTH} caracteres):`,
    );
    if (!next) return;
    await run(() => adminApi.resetPassword(user.id, next), `Senha de "${user.username}" alterada.`);
  }

  async function onDelete(user: ManagedUser) {
    const typed = window.prompt(
      `Isso apaga a conta e a ficha de "${user.username}" para sempre.\nDigite o usuário para confirmar:`,
    );
    if (typed !== user.username) return;
    await run(() => adminApi.remove(user.id), `Conta "${user.username}" apagada.`);
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Contas da mesa</p>
          <h1 className="page-title page-title-tip">
            Jogadores
            <Tip label="Ajuda: sobre esta página">
              Crie as contas dos jogadores e redefina senhas esquecidas.
            </Tip>
          </h1>
        </div>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p className="form-notice">{notice}</p>}

      <div className="page-split">
        <form className="card page-split-side players-new" onSubmit={onCreate}>
          <h2 className="card-title">Nova conta</h2>
          <div className="players-form">
            <div>
              <label className="label" htmlFor="new-username">
                Usuário
              </label>
              <input
                id="new-username"
                className="input"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="new-name">
                Nome do jogador
              </label>
              <input
                id="new-name"
                className="input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
              />
            </div>
            <div>
              <label className="label" htmlFor="new-password">
                Senha inicial
              </label>
              <input
                id="new-password"
                className="input"
                type="text"
                autoComplete="new-password"
                minLength={MIN_PASSWORD_LENGTH}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button className="vg-btn vg-btn-primary vg-btn-md" type="submit" disabled={busy}>
              Criar
            </button>
          </div>
          <p className="hint">
            O jogador pode trocar a senha depois em “Minha conta”. Ninguém, nem o mestre, consegue
            ver senhas já definidas.
          </p>
        </form>

        <section className="card page-split-main players-list">
          <h2 className="card-title">Contas</h2>
          {!users ? (
            <Loading>
              <SkeletonRows rows={3} trail />
            </Loading>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Usuário</th>
                    <th>Nome</th>
                    <th>Último acesso</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <span className="players-user">{u.username}</span>
                        <span className="small players-role">
                          {u.role === 'gm' ? 'Mestre' : 'Jogador'}
                        </span>
                      </td>
                      <td>{u.display_name || '—'}</td>
                      <td className="players-date">{formatDate(u.last_sign_in_at)}</td>
                      <td className="table-actions">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          title="Redefinir senha"
                          aria-label={`Redefinir senha de ${u.username}`}
                          onClick={() => onReset(u)}
                        >
                          Senha
                        </Button>
                        {u.id !== profile?.id && (
                          <Button
                            variant="ghost"
                            size="sm"
                            icon="trash"
                            className="is-danger"
                            disabled={busy}
                            title="Apagar conta"
                            aria-label={`Apagar conta de ${u.username}`}
                            onClick={() => onDelete(u)}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
