import { useEffect, useState, type FormEvent } from 'react';
import {
  createHandout,
  deleteHandout,
  listHandouts,
  listPlayers,
  recipientsLabel,
  sendHandout,
  signedImageUrl,
  type Handout,
  type Player,
} from './handouts';
import { RecipientPicker } from './RecipientPicker';
import { useHandoutPreview } from './handoutContext';
import './handouts.css';
import { Tip, useConfirm } from '../../ui';

const time = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

/** GM: prepare a handout (image, title, description) and send it to every player's screen. */
export function HandoutsPage() {
  const confirm = useConfirm();
  const preview = useHandoutPreview();
  const [list, setList] = useState<Handout[] | null>(null);
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [para, setPara] = useState<string[] | null>(null);

  useEffect(() => {
    void listHandouts().then(setList);
    void listPlayers().then(setPlayers);
  }, []);

  const nobody = para !== null && para.length === 0;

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
    destinatarios: para,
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
        para,
      );
      setList((l) => [h, ...(l ?? [])]);
      setTitulo('');
      setDescricao('');
      pick(null);
      setNotice(
        send
          ? `“${h.titulo}” enviado para ${recipientsLabel(para, players)}.`
          : `“${h.titulo}” guardado.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function resend(h: Handout, to: string[] | null) {
    try {
      const updated = await sendHandout(h.id, to);
      setList((l) => l?.map((x) => (x.id === h.id ? updated : x)) ?? l);
      setNotice(`“${h.titulo}” enviado para ${recipientsLabel(to, players)}.`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Cartas, bilhetes e pistas</p>
          <h1 className="page-title page-title-tip">
            Handouts
            <Tip label="Ajuda: sobre esta página">
              Imagem, título e descrição que aparecem na tela dos jogadores. Eles podem fechar
              depois de 3 segundos.
            </Tip>
          </h1>
        </div>
      </header>

      <div className="page-split">
        <section className="card page-split-side handouts-new">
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
              <RecipientPicker players={players} value={para} onChange={setPara} />
              <div className="row-wrap">
                <button type="submit" className="btn" disabled={busy || !titulo.trim() || nobody}>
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

        <section className="card page-split-main handouts-saved">
          <h2 className="card-title">Guardados</h2>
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
                  players={players}
                  onSend={(to) => void resend(h, to)}
                  onPreview={() => preview(h)}
                  onDelete={async () => {
                    if (
                      !(await confirm({
                        title: `Apagar “${h.titulo}”?`,
                        tone: 'danger',
                        confirmLabel: 'Apagar',
                      }))
                    )
                      return;
                    await deleteHandout(h);
                    setList((l) => l?.filter((x) => x.id !== h.id) ?? l);
                  }}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function HandoutRow({
  h,
  players,
  onSend,
  onPreview,
  onDelete,
}: {
  h: Handout;
  players: Player[];
  onSend: (to: string[] | null) => void;
  onPreview: () => void;
  onDelete: () => void;
}) {
  const [thumb, setThumb] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [to, setTo] = useState<string[] | null>(h.destinatarios);
  useEffect(() => {
    if (!h.imagem) return;
    let cancelled = false;
    void signedImageUrl(h.imagem).then((u) => !cancelled && setThumb(u));
    return () => {
      cancelled = true;
    };
  }, [h.imagem]);

  return (
    <li className="handout-row-wrap" aria-label={h.titulo}>
      <div className="handout-row">
        <div className="handout-thumb">{thumb ? <img src={thumb} alt="" /> : null}</div>
        <div className="handout-row-text">
          <strong>{h.titulo}</strong>
          <span className="hint">
            {h.sent_at
              ? `Enviado ${time(h.sent_at)} para ${recipientsLabel(h.destinatarios, players)}`
              : 'Rascunho'}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={choosing}
            onClick={() => setChoosing((c) => !c)}
          >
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
      </div>
      {choosing && (
        <div className="handout-resend">
          <RecipientPicker players={players} value={to} onChange={setTo} />
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-sm"
              disabled={to !== null && to.length === 0}
              onClick={() => {
                onSend(to);
                setChoosing(false);
              }}
            >
              Enviar para {recipientsLabel(to, players)}
            </button>
            <button type="button" className="btn-ghost btn-xs" onClick={() => setChoosing(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
