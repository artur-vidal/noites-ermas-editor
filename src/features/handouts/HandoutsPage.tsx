import { useEffect, useState, type FormEvent } from 'react';
import { whenIdle } from '../../lib/idle';
import {
  addMissingThumb,
  createHandout,
  isStatic,
  MODE_LABEL,
  deleteHandout,
  listHandouts,
  listPlayers,
  recipientsLabel,
  sendHandout,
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

const WHEN = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const time = (iso: string) => WHEN.format(new Date(iso));

/** GM: prepare a handout (image, title, description) and send it to every player's screen. */
/** Handouts whose missing thumbnail was already attempted in this tab (no retry loops). */
const thumbTried = new Set<string>();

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

  // Handouts from before list thumbnails get one, once, while the browser is idle.
  const missingThumbs = list?.filter((h) => h.imagem && !h.imagem_thumb && !thumbTried.has(h.id));
  const missingKey = missingThumbs?.map((h) => h.id).join() ?? '';
  useEffect(() => {
    if (!missingKey || !missingThumbs) return;
    let cancelled = false;
    const cancelIdle = whenIdle(async () => {
      for (const h of missingThumbs) {
        if (cancelled) return;
        thumbTried.add(h.id);
        const updated = await addMissingThumb(h);
        if (updated && !cancelled)
          setList((l) => l?.map((x) => (x.id === h.id ? updated : x)) ?? l);
      }
    });
    return () => {
      cancelled = true;
      cancelIdle();
    };
    // missingKey stands for missingThumbs (same rows).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey]);

  const nobody = para !== null && para.length === 0;
  const still = isStatic(modo);
  // A static handout is only its image, so it needs one.
  const ready = !!titulo.trim() && (!still || !!file);

  function pick(f: File | null) {
    if (localUrl) URL.revokeObjectURL(localUrl);
    setFile(f);
    setLocalUrl(f ? URL.createObjectURL(f) : null);
  }

  const draft = (): Handout => ({
    id: 'rascunho',
    titulo: titulo.trim() || 'Sem título',
    descricao: still ? '' : descricao.trim(),
    modo,
    imagem: null,
    imagem_thumb: null,
    sent_at: null,
    destinatarios: para,
    created_at: new Date().toISOString(),
  });

  async function save(send: boolean) {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const h = await createHandout(
        { titulo: titulo.trim(), descricao: still ? '' : descricao.trim(), modo },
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
            <ModePicker value={modo} onChange={setModo} />
            <Field
              label={still ? 'Nome' : 'Título'}
              hint={still ? 'Só você vê, para achar o handout na lista.' : undefined}
            >
              <Input value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} />
            </Field>
            {!still && (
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
            )}
            <div className="handout-image">
              <label className={`handout-image-slot ${localUrl ? 'has-image' : ''}`}>
                {localUrl ? (
                  <img src={localUrl} alt="Imagem escolhida" />
                ) : (
                  <span className="handout-image-hint">
                    {still ? 'imagem (obrigatória)' : 'imagem (opcional)'}
                  </span>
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
            <div className="handout-actions">
              <Button type="submit" icon="handouts" disabled={busy || !ready || nobody}>
                {busy ? 'Enviando…' : 'Enviar agora'}
              </Button>
              <Button
                variant="secondary"
                disabled={busy || !ready}
                onClick={() => void save(false)}
              >
                Guardar
              </Button>
              <Button
                variant="ghost"
                icon="eye"
                disabled={still ? !localUrl : !titulo.trim() && !localUrl}
                onClick={() => preview(draft(), localUrl)}
              >
                Pré-visualizar
              </Button>
            </div>
            <RecipientPicker players={players} value={para} onChange={setPara} />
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
  // The small copy when there is one (older handouts only have the full image).
  const small = h.imagem_thumb ?? h.imagem;
  useEffect(() => {
    if (!small) return;
    let cancelled = false;
    void signedImageUrl(small).then((u) => !cancelled && setThumb(u));
    return () => {
      cancelled = true;
    };
  }, [small]);

  return (
    <li className={`handout-row-wrap ${h.sent_at ? '' : 'is-draft'}`} aria-label={h.titulo}>
      <div className="handout-row">
        {thumb && (
          <div className="handout-thumb">
            <img src={thumb} alt="" decoding="async" />
          </div>
        )}
        <div className="handout-row-text">
          <strong>{h.titulo}</strong>
          <span className="small">
            {MODE_LABEL[h.modo] ?? 'Item'} ·{' '}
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
          <RecipientPicker players={players} value={to} onChange={setTo} />
        </div>
      )}
    </li>
  );
}
