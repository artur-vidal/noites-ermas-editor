import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import type { MediaAsset, MediaKind } from './controller';
import { useMedia, useMediaController } from './mediaContext';
import { detectVideoCodec, mobileWarning } from './videoFormat';
import { positionAt, readiness, type Channel, type PlaybackRow } from './timeline';
import './media.css';

const KINDS: { kind: MediaKind; label: string; accept: string }[] = [
  { kind: 'music', label: 'Música', accept: 'audio/*' },
  { kind: 'ambience', label: 'Ambiente', accept: 'audio/*' },
  { kind: 'sfx', label: 'Efeito sonoro', accept: 'audio/*' },
  { kind: 'video', label: 'Cutscene', accept: 'video/mp4,video/webm' },
];
const MAX_BYTES = 50 * 1024 * 1024;

const STATUS: Record<PlaybackRow['status'], string> = {
  idle: 'Parado',
  preparing: 'Carregando em todos…',
  playing: 'Tocando',
  paused: 'Pausado',
};

const fmt = (ms: number | null | undefined) => {
  if (ms === null || ms === undefined) return '—';
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Duration of an audio/video file, read in the browser before upload. */
function mediaDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(file.type.startsWith('video') ? 'video' : 'audio');
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = (ms: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(ms);
    };
    // Some files never report metadata: don't block the upload on it.
    const timer = setTimeout(() => finish(null), 5000);
    el.preload = 'metadata';
    el.onloadedmetadata = () =>
      finish(Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : null);
    el.onerror = () => finish(null);
    el.src = url;
  });
}

/** GM: media library and live control of music, ambience, sound effects and cutscenes. */
export function MediaPage() {
  const controller = useMediaController();
  const media = useMedia();
  if (!controller) return null;
  const byKind = (k: MediaKind) => media.assets.filter((a) => a.kind === k);

  return (
    <>
      <header>
        <h1 className="page-title">Mídia</h1>
        <p className="hint">
          Música e cutscenes começam juntas em todos, depois que todos que entraram na sessão
          carregarem. Ambiente e efeitos tocam na hora. Relógio sincronizado com ±
          {Number.isFinite(controller.clock.error) ? Math.round(controller.clock.error) : '…'} ms.
        </p>
      </header>
      {!media.joined && (
        <p className="form-notice">
          Para ouvir também, clique em “Entrar na sessão” no canto da tela (opcional para
          controlar).
        </p>
      )}
      {media.error && <p className="form-error">{media.error}</p>}

      <div className="cols">
        <div className="col col-main">
          <SyncedChannel channel="music" title="Música" assets={byKind('music')} loopControl />
          <SyncedChannel channel="video" title="Cutscenes" assets={byKind('video')} />
        </div>
        <div className="col col-side">
          <AmbienceChannel assets={byKind('ambience')} />
          <SfxBoard assets={byKind('sfx')} />
          <UploadCard />
        </div>
      </div>
    </>
  );
}

function ReadyList({ channel, row }: { channel: Channel; row: PlaybackRow }) {
  const media = useMedia();
  const r = readiness(media.clients, channel, row.token);
  if (r.joined.length === 0) return <p className="hint">Ninguém entrou na sessão ainda.</p>;
  return (
    <ul className="ready-list" aria-label="Quem já carregou">
      {r.joined.map((c) => (
        <li key={c.key} className={r.ready.includes(c) ? 'ok' : ''}>
          {r.ready.includes(c) ? '✓' : '…'} {c.username}
        </li>
      ))}
    </ul>
  );
}

function SyncedChannel({
  channel,
  title,
  assets,
  loopControl = false,
}: {
  channel: 'music' | 'video';
  title: string;
  assets: MediaAsset[];
  loopControl?: boolean;
}) {
  const controller = useMediaController()!;
  const media = useMedia();
  const row = media.rows[channel];
  if (!row) return null;
  const current = assets.find((a) => a.id === row.asset_id);
  const pos =
    row.status === 'playing' || row.status === 'paused'
      ? positionAt(row, controller.clock.now(), current?.duration_ms ?? null)
      : null;

  return (
    <section className="card" aria-label={`Canal: ${title}`}>
      <div className="card-head">
        <h2 className="card-title">{title}</h2>
        <span className={`badge ${row.status === 'playing' ? '' : 'badge-soft'}`}>
          {STATUS[row.status]}
        </span>
      </div>
      {current && row.status !== 'idle' && (
        <div className="now-playing">
          <strong>{current.title}</strong>
          <span className="hint">
            {fmt(pos?.positionMs ?? 0)} / {fmt(current.duration_ms)}
          </span>
        </div>
      )}
      {row.status === 'preparing' && <ReadyList channel={channel} row={row} />}
      <div className="row-actions wrap">
        {row.status === 'preparing' && (
          <button type="button" className="btn" onClick={() => void controller.startNow(channel)}>
            Começar agora
          </button>
        )}
        {row.status === 'playing' && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => void controller.pause(channel)}
          >
            Pausar
          </button>
        )}
        {row.status === 'paused' && (
          <button type="button" className="btn" onClick={() => void controller.startNow(channel)}>
            Continuar
          </button>
        )}
        {row.status !== 'idle' && (
          <button
            type="button"
            className="btn-ghost danger"
            onClick={() => void controller.stop(channel)}
          >
            Parar
          </button>
        )}
        {loopControl && (
          <label className="check">
            <input
              type="checkbox"
              checked={row.loop}
              onChange={(e) => void controller.setLoop(channel, e.target.checked)}
            />
            <span>Loop</span>
          </label>
        )}
        <label className="vol inline">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={row.volume}
            aria-label={`Volume do canal ${title}`}
            onChange={(e) => void controller.setGmVolume(channel, Number(e.target.value))}
          />
        </label>
      </div>
      <AssetList
        assets={assets}
        activeId={row.status !== 'idle' ? row.asset_id : null}
        actionLabel={channel === 'video' ? 'Exibir' : 'Tocar'}
        onAction={(a) =>
          void controller.prepare(channel, a.id, channel === 'music' ? row.loop : false)
        }
      />
    </section>
  );
}

function AmbienceChannel({ assets }: { assets: MediaAsset[] }) {
  const controller = useMediaController()!;
  const media = useMedia();
  const row = media.rows.ambience;
  if (!row) return null;
  return (
    <section className="card" aria-label="Canal: Ambiente">
      <div className="card-head">
        <h2 className="card-title">Ambiente</h2>
        <span className={`badge ${row.status === 'playing' ? '' : 'badge-soft'}`}>
          {STATUS[row.status]}
        </span>
      </div>
      <div className="row-actions wrap">
        {row.status !== 'idle' && (
          <button
            type="button"
            className="btn-ghost danger"
            onClick={() => void controller.stop('ambience')}
          >
            Parar
          </button>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={row.loop}
            onChange={(e) => void controller.setLoop('ambience', e.target.checked)}
          />
          <span>Loop</span>
        </label>
        <label className="vol inline">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={row.volume}
            aria-label="Volume do canal Ambiente"
            onChange={(e) => void controller.setGmVolume('ambience', Number(e.target.value))}
          />
        </label>
      </div>
      <AssetList
        assets={assets}
        activeId={row.status !== 'idle' ? row.asset_id : null}
        actionLabel="Tocar"
        onAction={(a) => void controller.playAmbience(a.id, row.loop)}
      />
    </section>
  );
}

function SfxBoard({ assets }: { assets: MediaAsset[] }) {
  const controller = useMediaController()!;
  return (
    <section className="card" aria-label="Efeitos sonoros">
      <h2 className="card-title">Efeitos</h2>
      {assets.length === 0 ? (
        <p className="hint">Nenhum efeito ainda.</p>
      ) : (
        <div className="sfx-grid">
          {assets.map((a) => (
            <button
              key={a.id}
              type="button"
              className="btn-ghost sfx-btn"
              onClick={() => void controller.playSfx(a.id)}
            >
              {a.title}
            </button>
          ))}
        </div>
      )}
      <AssetList assets={assets} activeId={null} actionLabel={null} onAction={() => {}} />
    </section>
  );
}

function AssetList({
  assets,
  activeId,
  actionLabel,
  onAction,
}: {
  assets: MediaAsset[];
  activeId: string | null | undefined;
  actionLabel: string | null;
  onAction: (a: MediaAsset) => void;
}) {
  async function remove(a: MediaAsset) {
    if (!supabase || !window.confirm(`Apagar "${a.title}" da biblioteca?`)) return;
    await supabase.storage.from('media').remove([a.storage_path]);
    await supabase.from('media_assets').delete().eq('id', a.id);
  }
  if (assets.length === 0) return <p className="hint">Nenhum arquivo. Envie em “Enviar mídia”.</p>;
  return (
    <ul className="asset-list">
      {assets.map((a) => (
        <li key={a.id} className={a.id === activeId ? 'is-active' : ''}>
          <span className="asset-title">{a.title}</span>
          <span className="hint">{fmt(a.duration_ms)}</span>
          {actionLabel && (
            <button
              type="button"
              className="btn btn-sm"
              aria-label={`${actionLabel} ${a.title}`}
              onClick={() => onAction(a)}
            >
              {actionLabel}
            </button>
          )}
          <button
            type="button"
            className="btn-ghost danger"
            aria-label={`Apagar ${a.title}`}
            onClick={() => void remove(a)}
          >
            ✕
          </button>
        </li>
      ))}
    </ul>
  );
}

function UploadCard() {
  const [kind, setKind] = useState<MediaKind>('music');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [warn, setWarn] = useState<string[]>([]);
  const accept = KINDS.find((k) => k.kind === kind)!.accept;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase || files.length === 0) return;
    setBusy(true);
    setMsg(null);
    setWarn([]);
    const done: string[] = [];
    const warnings: string[] = [];
    try {
      for (const file of files) {
        if (file.size > MAX_BYTES) throw new Error(`"${file.name}" passa de 50 MB.`);
        const duration = await mediaDuration(file);
        if (kind === 'video') {
          const warning = mobileWarning(detectVideoCodec(new Uint8Array(await file.arrayBuffer())));
          if (warning) warnings.push(`Atenção: "${file.name}" ${warning}`);
        }
        const ext = file.name.split('.').pop()?.toLowerCase() ?? 'bin';
        const path = `${kind}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage
          .from('media')
          .upload(path, file, { contentType: file.type });
        if (up.error) throw new Error(up.error.message);
        const title = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        const ins = await supabase.from('media_assets').insert({
          kind,
          title,
          storage_path: path,
          duration_ms: duration,
          size_bytes: file.size,
        });
        if (ins.error) throw new Error(ins.error.message);
        done.push(title);
      }
      setMsg(`Enviado: ${done.join(', ')}`);
      setFiles([]);
    } catch (err) {
      setMsg(
        `Erro: ${(err as Error).message}${done.length ? ` (enviados antes: ${done.join(', ')})` : ''}`,
      );
    } finally {
      setWarn(warnings);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit} aria-label="Enviar mídia">
      <h2 className="card-title">Enviar mídia</h2>
      <div>
        <label className="label" htmlFor="up-kind">
          Tipo
        </label>
        <select
          id="up-kind"
          className="input"
          value={kind}
          onChange={(e) => setKind(e.target.value as MediaKind)}
        >
          {KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="up-files">
          Arquivos (até 50 MB cada)
        </label>
        <input
          id="up-files"
          className="input"
          type="file"
          accept={accept}
          multiple
          onChange={(e) => setFiles([...(e.target.files ?? [])])}
        />
      </div>
      {msg && <p className={msg.startsWith('Erro') ? 'form-error' : 'form-notice'}>{msg}</p>}
      {warn.map((w) => (
        <p key={w} className="form-error" role="alert">
          {w}
        </p>
      ))}
      <button type="submit" className="btn" disabled={busy || files.length === 0}>
        {busy ? 'Enviando…' : 'Enviar'}
      </button>
    </form>
  );
}
