import { useState, type FormEvent } from 'react';
import { Button, Icon, Tip } from '../../ui';
import { Slider } from '../../ui/LocalFirstInputs';
import { supabase } from '../../lib/supabase';
import { IMMUTABLE_CACHE } from '../../lib/signedUrls';
import type { MediaKind } from './controller';
import { useMedia, useMediaController } from './mediaContext';
import { decodeOffline, storedPeaks } from './peaks';
import { readiness, type Channel, type PlaybackRow } from './timeline';
import { mediaContentType, STATUS } from './mediaFormat';
import { useAllReady, useLibrary } from './useMediaLibrary';
import { detectVideoCodec, mobileWarning } from './videoFormat';

const MAX_BYTES = 50 * 1024 * 1024;

export function StatusBadge({ row }: { row: PlaybackRow }) {
  return (
    <span className={`badge ${row.status === 'playing' ? '' : 'badge-soft'}`}>
      {STATUS[row.status]}
    </span>
  );
}

/** Who already loaded what the GM prepared (chips), and how many of them. */
export function ReadyList({
  channel,
  row,
  label = 'Quem já carregou',
}: {
  channel: Channel;
  row: PlaybackRow;
  label?: string;
}) {
  const media = useMedia();
  const r = readiness(media.clients, channel, row.token);
  if (r.joined.length === 0) return <p className="hint">Ninguém entrou na sessão ainda.</p>;
  return (
    <div className="ready-row">
      <ul className="ready-list" aria-label={label}>
        {r.joined.map((c) => {
          const ok = r.ready.includes(c);
          return (
            <li key={c.key} className={ok ? 'ok' : ''}>
              {ok ? <Icon name="check" size={14} label="pronto" /> : '…'} {c.username}
            </li>
          );
        })}
      </ul>
      <span className="note ready-count">
        {r.ready.length} de {r.joined.length}
      </span>
    </div>
  );
}

/**
 * "Começar" (only once everyone loaded) and "Cancelar": the loading stops; a music that was
 * playing meanwhile simply carries on.
 */
export function StartButtons({ channel }: { channel: 'music' | 'video' }) {
  const controller = useMediaController()!;
  const ready = useAllReady(channel);
  return (
    <div className="row-actions wrap">
      <Button disabled={!ready} onClick={() => void controller.startNow(channel)}>
        Começar
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          void (channel === 'music' ? controller.cancelPrepare() : controller.stop(channel))
        }
      >
        Cancelar
      </Button>
      <Tip label="Ajuda: quando começa">
        Começar libera quando todos que entraram na sessão carregarem. Cancelar desiste do
        carregamento; a música que estava tocando continua.
      </Tip>
    </div>
  );
}

export function VolumeSlider({
  value,
  onValue,
  label,
}: {
  value: number;
  onValue: (v: number) => void;
  label: string;
}) {
  return (
    <label className="media-volume">
      <span className="note">volume</span>
      <Slider min={0} max={1} step={0.05} value={value} aria-label={label} onValue={onValue} />
    </label>
  );
}

const seconds = (ms: number) => `${(ms / 1000).toLocaleString('pt-BR')} s`;

/** Fade in / fade out (and, for music, how one track replaces another). */
export function FadeSettings({
  channel,
  row,
  title,
  transition = false,
}: {
  channel: 'music' | 'ambience';
  row: PlaybackRow;
  title: string;
  transition?: boolean;
}) {
  const controller = useMediaController()!;
  return (
    <details className="fade-settings">
      <summary>
        Fades: entrada {seconds(row.fade_in_ms)} · saída {seconds(row.fade_out_ms)}
        {transition && ` · ${row.transition === 'crossfade' ? 'crossfade' : 'sai e depois entra'}`}
      </summary>
      <div className="fade-grid">
        <label className="vol">
          <span>Fade de entrada: {seconds(row.fade_in_ms)}</span>
          <Slider
            min={0}
            max={10_000}
            step={250}
            value={row.fade_in_ms}
            aria-label={`Fade de entrada: ${title}`}
            onValue={(v) => void controller.setSettings(channel, { fade_in_ms: v })}
          />
        </label>
        <label className="vol">
          <span>Fade de saída: {seconds(row.fade_out_ms)}</span>
          <Slider
            min={0}
            max={10_000}
            step={250}
            value={row.fade_out_ms}
            aria-label={`Fade de saída: ${title}`}
            onValue={(v) => void controller.setSettings(channel, { fade_out_ms: v })}
          />
        </label>
        {transition && (
          <label>
            <span className="label">Ao trocar de música</span>
            <select
              className="input"
              value={row.transition}
              aria-label="Transição entre músicas"
              onChange={(e) =>
                void controller.setSettings(channel, {
                  transition: e.target.value as PlaybackRow['transition'],
                })
              }
            >
              <option value="crossfade">Crossfade (uma entra enquanto a outra sai)</option>
              <option value="sequence">Sai e depois entra</option>
            </select>
          </label>
        )}
      </div>
      <p className="hint">
        A entrada vale no começo da faixa; a saída ao parar, no fim de uma faixa sem loop e quando
        outra música a substitui.
      </p>
    </details>
  );
}

/** Up / down arrows that move an item in its library (off while a search filters it). */
export function MoveButtons({
  title,
  index,
  count,
  disabled = false,
  onMove,
}: {
  title: string;
  index: number;
  count: number;
  disabled?: boolean;
  onMove: (to: number) => void;
}) {
  return (
    <span className="move-btns">
      <button
        type="button"
        className="icon-btn"
        aria-label={`Subir ${title}`}
        disabled={disabled || index === 0}
        onClick={() => onMove(index - 1)}
      >
        <Icon name="chevron-up" size={16} />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Descer ${title}`}
        disabled={disabled || index === count - 1}
        onClick={() => onMove(index + 1)}
      >
        <Icon name="chevron-down" size={16} />
      </button>
    </span>
  );
}

/** The search box over a library: filters by title (no case, no accents). */
export function SearchField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <div className="lib-search" role="search">
      <Icon name="search" size={16} className="lib-search-icon" />
      <input
        type="search"
        value={value}
        placeholder="Buscar"
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onChange('')}
      />
      {value && (
        <button
          type="button"
          className="media-ib"
          aria-label="Limpar a busca"
          title="Limpar a busca"
          onClick={() => onChange('')}
        >
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}

/** Duration of an audio/video file, read in the browser before upload. */
function mediaDuration(file: File, video: boolean): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(video ? 'video' : 'audio');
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

const KIND_TEXT: Record<MediaKind, { what: string; accept: string }> = {
  music: { what: 'músicas', accept: 'audio/*' },
  ambience: { what: 'ambientes', accept: 'audio/*' },
  sfx: { what: 'efeitos', accept: 'audio/*' },
  video: { what: 'cutscenes', accept: 'video/mp4,video/webm' },
};

/** The upload strip at the bottom of each tab; the kind comes from the tab. */
export function UploadStrip({ kind }: { kind: MediaKind }) {
  const controller = useMediaController();
  const library = useLibrary(kind);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [warn, setWarn] = useState<string[]>([]);
  const [inputKey, setInputKey] = useState(0);
  const { what, accept } = KIND_TEXT[kind];
  const id = `up-${kind}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase || files.length === 0) return;
    setBusy(true);
    setMsg(null);
    setWarn([]);
    const done: string[] = [];
    const warnings: string[] = [];
    let order = library.reduce((max, a) => Math.max(max, a.sort_order), -1);
    try {
      for (const file of files) {
        if (file.size > MAX_BYTES) throw new Error(`"${file.name}" passa de 50 MB.`);
        const contentType = mediaContentType(file, kind);
        if (!contentType) {
          throw new Error(
            `"${file.name}": formato não suportado. Use ${kind === 'video' ? 'MP4 ou WebM' : 'MP3, OGG, WAV, M4A/AAC ou WebM'}.`,
          );
        }
        const duration = await mediaDuration(file, kind === 'video');
        let peaks: number[] | null = null;
        if (kind === 'video') {
          const warning = mobileWarning(detectVideoCodec(new Uint8Array(await file.arrayBuffer())));
          if (warning) warnings.push(`Atenção: "${file.name}" ${warning}`);
        } else if (kind === 'music') {
          // The player's waveform; a file the browser can't decode simply goes without one.
          peaks = await decodeOffline(await file.arrayBuffer()).then(storedPeaks, () => null);
        }
        const ext = file.name.split('.').pop()?.toLowerCase() ?? 'bin';
        const path = `${kind}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage
          .from('media')
          // Re-typed: supabase-js sends a Blob as multipart, where its own type wins.
          .upload(path, file.slice(0, file.size, contentType), {
            contentType,
            cacheControl: IMMUTABLE_CACHE,
          });
        if (up.error) throw new Error(up.error.message);
        const title = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        const ins = await supabase.from('media_assets').insert({
          kind,
          title,
          storage_path: path,
          duration_ms: duration,
          size_bytes: file.size,
          sort_order: ++order,
          peaks,
        });
        if (ins.error) throw new Error(ins.error.message);
        done.push(title);
      }
      await controller?.refreshAssets();
      setMsg(`Enviado: ${done.join(', ')}`);
      setFiles([]);
      setInputKey((k) => k + 1);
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
    <form className="upload-strip" onSubmit={submit} aria-label={`Enviar ${what}`}>
      <label className="note" htmlFor={id}>
        enviar {what}
      </label>
      <input
        key={inputKey}
        id={id}
        className="vg-file"
        type="file"
        accept={accept}
        multiple
        aria-label={`Arquivos de ${what} (até 50 MB cada)`}
        onChange={(e) => setFiles([...(e.target.files ?? [])])}
      />
      {kind === 'video' && (
        <Tip label="Ajuda: formato do vídeo">MP4 com vídeo H.264 e áudio AAC, até 50 MB.</Tip>
      )}
      <Button type="submit" size="sm" icon="plus" disabled={busy || files.length === 0}>
        {busy ? 'Enviando…' : 'Enviar'}
      </Button>
      {msg && (
        <p className={`upload-msg ${msg.startsWith('Erro') ? 'form-error' : 'form-notice'}`}>
          {msg}
        </p>
      )}
      {warn.map((w) => (
        <p key={w} className="upload-msg form-error" role="alert">
          {w}
        </p>
      ))}
    </form>
  );
}
