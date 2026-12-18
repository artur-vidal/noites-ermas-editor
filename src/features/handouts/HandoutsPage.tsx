import { useEffect, useState, type FormEvent } from 'react';
import {
  createHandout,
  deleteHandout,
  listHandouts,
  listPlayers,
  recipientsLabel,
  sendHandout,
  setHandoutMode,
  signedImageUrl,
  type Handout,
  type HandoutMode,
  type Player,
} from './handouts';
import { ModePicker } from './ModePicker';
import { RecipientPicker } from './RecipientPicker';
import { useHandoutPreview } from './handoutContext';
import './handouts.css';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Loading,
  Note,
  SkeletonRows,
  TextArea,
  Tip,
  useConfirm,
} from '../../ui';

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
  const [modo, setModo] = useState<HandoutMode>('item');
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
    modo,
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
        { titulo: titulo.trim(), descricao: descricao.trim(), modo },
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

  /** Optimistic: the choice shows at once and is undone if saving fails. */
  async function changeMode(h: Handout, m: HandoutMode) {
    const put = (modo: HandoutMode) =>
      setList((l) => l?.map((x) => (x.id === h.id ? { ...x, modo } : x)) ?? l);
    put(m);
    try {
      await setHandoutMode(h.id, m);
    } catch (e) {
      put(h.modo);
      setError((e as Error).message);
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

      <div className="handouts-layout">
        <section className="handouts-saved" aria-labelledby="handouts-saved-title">
          <h2 id="handouts-saved-title" className="heading sheet-h">
            Guardados
          </h2>
          {list === null ? (
            <Loading>
              <SkeletonRows rows={3} trail sheets />
            </Loading>
          ) : list.length === 0 ? (
            <EmptyState icon="handouts" title="Nenhum ainda." />
          ) : (
            <ul className="plain-list handout-list" aria-label="Handouts guardados">
              {list.map((h) => (
                <HandoutRow
                  key={h.id}
                  h={h}
                  players={players}
                  onSend={(to) => void resend(h, to)}
                  onMode={(m) => void changeMode(h, m)}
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

        <Card title="Novo handout" className="handouts-new">
          <form
            className="handout-form"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void save(true);
            }}
          >
            <Field label="Título">
              <Input value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} />
            </Field>
            <Field
              label="Descrição"
              hint="Aparece para os jogadores embaixo do título, na fonte das histórias."
            >
              <TextArea
                className="lore"
                rows={5}
                maxLength={4000}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </Field>
            <div className="handout-image">
              <label className={`handout-image-slot ${localUrl ? 'has-image' : ''}`}>
                {localUrl ? (
                  <img src={localUrl} alt="Imagem escolhida" />
                ) : (
                  <span className="handout-image-hint">imagem (opcional)</span>
                )}
                <input
                  type="file"
                  accept="image/*"
                  aria-label={file ? 'Trocar imagem' : 'Escolher imagem'}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = '';
                    if (f) pick(f);
                  }}
                />
              </label>
              {file && (
                <Button variant="ghost" size="sm" icon="trash" onClick={() => pick(null)}>
                  Tirar imagem
                </Button>
              )}
            </div>
            <ModePicker value={modo} onChange={setModo} />
            <RecipientPicker players={players} value={para} onChange={setPara} />
            <div className="handout-actions">
              <Button type="submit" icon="handouts" disabled={busy || !titulo.trim() || nobody}>
                {busy ? 'Enviando…' : 'Enviar agora'}
              </Button>
              <Button
                variant="secondary"
                disabled={busy || !titulo.trim()}
                onClick={() => void save(false)}
              >
                Guardar
              </Button>
              <Button
                variant="ghost"
                icon="eye"
                disabled={!titulo.trim() && !localUrl}
                onClick={() => preview(draft(), localUrl)}
              >
                Pré-visualizar
              </Button>
            </div>
          </form>
          {notice && (
            <Note tone="glow" write>
              <span role="status">{notice}</span>
            </Note>
          )}
          {error && <p className="form-error">{error}</p>}
        </Card>
      </div>
    </>
  );
}

function HandoutRow({
  h,
  players,
  onSend,
  onMode,
  onPreview,
  onDelete,
}: {
  h: Handout;
  players: Player[];
  onSend: (to: string[] | null) => void;
  onMode: (m: HandoutMode) => void;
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
    <li className={`handout-row-wrap ${h.sent_at ? '' : 'is-draft'}`} aria-label={h.titulo}>
      <div className="handout-row">
        {thumb && (
          <div className="handout-thumb">
            <img src={thumb} alt="" />
          </div>
        )}
        <div className="handout-row-text">
          <strong>{h.titulo}</strong>
          <span className="small">
            {h.modo === 'ser' ? 'Ser · ' : 'Item · '}
            {h.sent_at
              ? `Enviado ${time(h.sent_at)} para ${recipientsLabel(h.destinatarios, players)}`
              : 'Rascunho'}
          </span>
        </div>
        <div className="handout-row-actions">
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={choosing}
            onClick={() => setChoosing((c) => !c)}
          >
            {h.sent_at ? 'Reenviar' : 'Enviar'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="eye"
            aria-label={`Ver ${h.titulo} como os jogadores`}
            title="Pré-visualizar"
            onClick={onPreview}
          />
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            aria-label={`Apagar ${h.titulo}`}
            onClick={onDelete}
          />
        </div>
      </div>
      {choosing && (
        <div className="handout-resend">
          <ModePicker value={h.modo} onChange={onMode} />
          <RecipientPicker players={players} value={to} onChange={setTo} />
          <div className="handout-actions">
            <Button
              size="sm"
              disabled={to !== null && to.length === 0}
              onClick={() => {
                onSend(to);
                setChoosing(false);
              }}
            >
              Enviar para {recipientsLabel(to, players)}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setChoosing(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
