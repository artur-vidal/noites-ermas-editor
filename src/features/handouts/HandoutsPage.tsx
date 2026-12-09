import { useEffect, useState, type FormEvent } from 'react';
import {
  createHandout,
  deleteHandout,
  listHandouts,
  sendHandout,
  signedImageUrl,
  type Handout,
} from './handouts';
import { useHandoutPreview } from './handoutContext';
import './handouts.css';

const time = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

/** GM: prepare a handout (image, title, description) and send it to every player's screen. */
export function HandoutsPage() {
  const preview = useHandoutPreview();
  const [list, setList] = useState<Handout[] | null>(null);
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listHandouts().then(setList);
  }, []);

  function pick(f: File | null) {
    if (localUrl) URL.revokeObjectURL(localUrl);
    setFile(f);
    setLocalUrl(f ? URL.createObjectURL(f) : null);
  }

  const draft = (): Handout => ({
    id: 'rascunho',
    titulo: titulo.trim() || 'Sem título',
    descricao: descricao.trim(),
    imagem: null,
    sent_at: null,
    created_at: new Date().toISOString(),
  });

  async function save(send: boolean) {
    if (!titulo.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const h = await createHandout(
        { titulo: titulo.trim(), descricao: descricao.trim() },
        file,
        send,
      );
      setList((l) => [h, ...(l ?? [])]);
      setTitulo('');
      setDescricao('');
      pick(null);
      setNotice(send ? `“${h.titulo}” enviado aos jogadores.` : `“${h.titulo}” guardado.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function resend(h: Handout) {
    try {
      const updated = await sendHandout(h.id);
      setList((l) => l?.map((x) => (x.id === h.id ? updated : x)) ?? l);
      setNotice(`“${h.titulo}” enviado aos jogadores.`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <header>
        <h1 className="page-title">Handouts</h1>
        <p className="hint">
          Imagem, título e descrição que aparecem na tela dos jogadores. Eles podem fechar depois de
          3 segundos.
        </p>
      </header>

      <section className="card">
        <h2 className="card-title">Novo handout</h2>
        <form
          className="handout-form"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void save(true);
          }}
        >
          <div className="handout-form-image">
            {localUrl ? (
              <img src={localUrl} alt="Imagem escolhida" />
            ) : (
              <span className="hint">Sem imagem</span>
            )}
            <label className="btn-ghost btn-xs handout-file">
              {file ? 'Trocar imagem' : 'Escolher imagem'}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  if (f) pick(f);
                }}
              />
            </label>
            {file && (
              <button type="button" className="btn-ghost btn-xs" onClick={() => pick(null)}>
                Tirar imagem
              </button>
            )}
          </div>
          <div className="handout-form-text">
            <label className="label">
              Título
              <input
                className="input"
                value={titulo}
                maxLength={120}
                onChange={(e) => setTitulo(e.target.value)}
              />
            </label>
            <label className="label">
              Descrição
              <textarea
                className="input"
                rows={6}
                maxLength={4000}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </label>
            <div className="row-wrap">
              <button type="submit" className="btn" disabled={busy || !titulo.trim()}>
                {busy ? 'Enviando…' : 'Enviar agora'}
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={busy || !titulo.trim()}
                onClick={() => void save(false)}
              >
                Salvar sem enviar
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={!titulo.trim() && !localUrl}
                onClick={() => preview(draft(), localUrl)}
              >
                Pré-visualizar
              </button>
            </div>
          </div>
        </form>
        {notice && (
          <p className="form-notice" role="status">
            {notice}
          </p>
        )}
        {error && <p className="form-error">{error}</p>}
      </section>

      <section className="card">
        <h2 className="card-title">Handouts</h2>
        {list === null ? (
          <p className="hint">Carregando…</p>
        ) : list.length === 0 ? (
          <p className="hint">Nenhum ainda.</p>
        ) : (
          <ul className="plain-list handout-list" aria-label="Handouts guardados">
            {list.map((h) => (
              <HandoutRow
                key={h.id}
                h={h}
                onSend={() => void resend(h)}
                onPreview={() => preview(h)}
                onDelete={async () => {
                  if (!confirm(`Apagar “${h.titulo}”?`)) return;
                  await deleteHandout(h);
                  setList((l) => l?.filter((x) => x.id !== h.id) ?? l);
                }}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function HandoutRow({
  h,
  onSend,
  onPreview,
  onDelete,
}: {
  h: Handout;
  onSend: () => void;
  onPreview: () => void;
  onDelete: () => void;
}) {
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    if (!h.imagem) return;
    let cancelled = false;
    void signedImageUrl(h.imagem).then((u) => !cancelled && setThumb(u));
    return () => {
      cancelled = true;
    };
  }, [h.imagem]);

  return (
    <li className="handout-row" aria-label={h.titulo}>
      <div className="handout-thumb">{thumb ? <img src={thumb} alt="" /> : null}</div>
      <div className="handout-row-text">
        <strong>{h.titulo}</strong>
        <span className="hint">{h.sent_at ? `Enviado ${time(h.sent_at)}` : 'Rascunho'}</span>
      </div>
      <div className="row-wrap">
        <button type="button" className="btn btn-sm" onClick={onSend}>
          {h.sent_at ? 'Reenviar' : 'Enviar'}
        </button>
        <button type="button" className="btn-ghost btn-xs" onClick={onPreview}>
          Pré-visualizar
        </button>
        <button
          type="button"
          className="btn-ghost btn-xs danger"
          aria-label={`Apagar ${h.titulo}`}
          onClick={onDelete}
        >
          Apagar
        </button>
      </div>
    </li>
  );
}
