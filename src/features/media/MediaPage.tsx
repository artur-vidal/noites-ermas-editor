import { Button, Card, Icon, Tip } from '../../ui';
import { type CSSProperties, type FormEvent, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { MediaAsset, MediaKind } from './controller';
import { useMedia, useMediaController } from './mediaContext';
import { detectVideoCodec, mobileWarning } from './videoFormat';
import { Slider, Toggle } from '../../ui/LocalFirstInputs';
import { positionAt, readiness, type Channel, type PlaybackRow } from './timeline';
import './media.css';
import { useConfirm } from '../../ui';
import { IMMUTABLE_CACHE } from '../../lib/signedUrls';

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
      <header className="page-head">
        <div>
          <p className="eyebrow page-eyebrow">Toca para todos os jogadores</p>
          <h1 className="page-title page-title-tip">
            Mídia
            <Tip label="Ajuda: sobre esta página">
              Música e cutscenes começam juntas em todos, depois que todos que entraram na sessão
              carregarem. Ambiente e efeitos tocam na hora. Relógio sincronizado com ±
              {Number.isFinite(controller.clock.error) ? Math.round(controller.clock.error) : '…'}{' '}
              ms.
            </Tip>
          </h1>
        </div>
      </header>
      {!media.joined && (
        <p className="form-notice">
          Para ouvir também, clique em “Entrar na sessão” no canto da tela (opcional para
          controlar).
        </p>
      )}
      {media.error && <p className="form-error">{media.error}</p>}

      <div className="page-split media-layout">
        <div className="page-split-main">
          <MusicChannel assets={byKind('music')} />
          <AmbienceChannel assets={byKind('ambience')} />
        </div>
        <div className="page-split-side">
          <VideoChannel assets={byKind('video')} music={byKind('music')} />
          <SfxBoard assets={byKind('sfx')} />
          <UploadCard />
        </div>
      </div>
    </>
  );
}

function ReadyList({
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
    <ul className="ready-list" aria-label={label}>
      {r.joined.map((c) => (
        <li key={c.key} className={r.ready.includes(c) ? 'ok' : ''}>
          {r.ready.includes(c) ? <Icon name="check" size={14} label="pronto" /> : '…'} {c.username}
        </li>
      ))}
    </ul>
  );
}

function StatusBadge({ row }: { row: PlaybackRow }) {
  return (
    <span className={`badge ${row.status === 'playing' ? '' : 'badge-soft'}`}>
      {STATUS[row.status]}
    </span>
  );
}

function NowPlaying({ row, asset }: { row: PlaybackRow; asset: MediaAsset | undefined }) {
  const controller = useMediaController()!;
  const [, tick] = useState(0);
  const playing = row.status === 'playing';
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, [playing]);
  if (!asset || row.status === 'idle') return null;
  const pos =
    row.status === 'playing' || row.status === 'paused'
      ? positionAt(row, controller.clock.now(), asset.duration_ms)
      : null;
  const at = pos?.positionMs ?? 0;
  const ratio = asset.duration_ms ? Math.min(1, at / asset.duration_ms) : 0;
  return (
    <div className="now-playing">
      <p className="now-playing-title">{asset.title}</p>
      <span className="now-playing-bar" aria-hidden="true">
        <span style={{ '--v': ratio } as CSSProperties} />
      </span>
      <span className="now-playing-times">
        <span>{fmt(at)}</span>
        <span className="now-playing-sep" aria-hidden="true">
          /
        </span>
        <span>{fmt(asset.duration_ms)}</span>
      </span>
    </div>
  );
}

/** Start / pause / resume / stop for a synchronized channel. */
function TransportButtons({ channel, row }: { channel: 'music' | 'video'; row: PlaybackRow }) {
  const controller = useMediaController()!;
  return (
    <>
      {row.status === 'preparing' && (
        <Button onClick={() => void controller.startNow(channel)}>Começar agora</Button>
      )}
      {row.status === 'playing' && (
        <Button onClick={() => void controller.pause(channel)}>Pausar</Button>
      )}
      {row.status === 'paused' && (
        <Button onClick={() => void controller.startNow(channel)}>Continuar</Button>
      )}
      {row.status !== 'idle' && (
        <Button variant="secondary" onClick={() => void controller.stop(channel)}>
          Parar
        </Button>
      )}
    </>
  );
}

function VolumeSlider({
  channel,
  row,
  title,
}: {
  channel: Channel;
  row: PlaybackRow;
  title: string;
}) {
  const controller = useMediaController()!;
  return (
    <label className="vol inline">
      <span>Volume</span>
      <Slider
        min={0}
        max={1}
        step={0.05}
        value={row.volume}
        aria-label={`Volume do canal ${title}`}
        onValue={(v) => void controller.setGmVolume(channel, v)}
      />
    </label>
  );
}

function LoopToggle({ channel, row }: { channel: Channel; row: PlaybackRow }) {
  const controller = useMediaController()!;
  return (
    <label className="check">
      <Toggle checked={row.loop} onChecked={(v) => void controller.setLoop(channel, v)} />
      <span>Loop</span>
    </label>
  );
}

const seconds = (ms: number) => `${(ms / 1000).toLocaleString('pt-BR')} s`;

/** Fade in / fade out (and, for music, how one track replaces another). */
function FadeSettings({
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

function MusicChannel({ assets }: { assets: MediaAsset[] }) {
  const controller = useMediaController()!;
  const media = useMedia();
  const row = media.rows.music;
  if (!row) return null;
  const current = assets.find((a) => a.id === row.asset_id);
  const waitsForVideo = row.start_with === 'video' && row.status === 'preparing';
  return (
    <Card
      aria-label="Canal: Música"
      className="media-channel"
      tone={row.status === 'playing' ? 'lit' : 'default'}
      eyebrow={row.status === 'playing' ? 'No ar' : undefined}
      title="Música"
      actions={
        <>
          <StatusBadge row={row} />
          <Tip label="Ajuda: um som por vez">Tocar uma música interrompe o ambiente.</Tip>
        </>
      }
    >
      <NowPlaying row={row} asset={current} />
      {waitsForVideo ? (
        <p className="hint">Começa junto com a cutscene.</p>
      ) : (
        row.status === 'preparing' && <ReadyList channel="music" row={row} />
      )}
      {row.start_with === 'video' && row.status === 'playing' && (
        <p className="hint">Começou com a cutscene e continua depois dela.</p>
      )}
      <div className="row-actions wrap">
        <TransportButtons channel="music" row={row} />
        <LoopToggle channel="music" row={row} />
        <VolumeSlider channel="music" row={row} title="Música" />
      </div>
      <FadeSettings channel="music" row={row} title="Música" transition />
      <AssetList
        assets={assets}
        activeId={row.status !== 'idle' ? row.asset_id : null}
        actionLabel="Tocar"
        onAction={(a) => void controller.prepareMusic(a.id)}
      />
    </Card>
  );
}

function VideoChannel({ assets, music }: { assets: MediaAsset[]; music: MediaAsset[] }) {
  const controller = useMediaController()!;
  const media = useMedia();
  const [withMusic, setWithMusic] = useState('');
  const [stopAudio, setStopAudio] = useState(false);
  const row = media.rows.video;
  if (!row) return null;
  const current = assets.find((a) => a.id === row.asset_id);
  const musicRow = media.rows.music;
  const linked = musicRow?.start_with === 'video' && musicRow.status === 'preparing';
  return (
    <Card
      aria-label="Canal: Cutscenes"
      className="media-channel"
      tone={row.status === 'playing' ? 'lit' : 'default'}
      title="Cutscenes"
      actions={<StatusBadge row={row} />}
    >
      <NowPlaying row={row} asset={current} />
      {row.status === 'preparing' && <ReadyList channel="video" row={row} />}
      {row.status === 'preparing' && linked && musicRow && (
        <ReadyList channel="music" row={musicRow} label="Quem já carregou a música" />
      )}
      <div className="row-actions wrap">
        <TransportButtons channel="video" row={row} />
        <VolumeSlider channel="video" row={row} title="Cutscenes" />
      </div>
      <label className="with-music">
        <span className="label">Música junto (começa com a cutscene e continua depois)</span>
        <select className="input" value={withMusic} onChange={(e) => setWithMusic(e.target.value)}>
          <option value="">Nenhuma</option>
          {music.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </select>
      </label>
      {!withMusic && (
        <label className="check">
          <input
            type="checkbox"
            checked={stopAudio}
            onChange={(e) => setStopAudio(e.target.checked)}
          />
          <span>Parar música (e ambiente) em vez de pausar</span>
        </label>
      )}
      <AssetList
        assets={assets}
        activeId={row.status !== 'idle' ? row.asset_id : null}
        actionLabel="Exibir"
        onAction={(a) =>
          void controller.prepareVideo(a.id, withMusic || null, !withMusic && stopAudio)
        }
      />
    </Card>
  );
}

function AmbienceChannel({ assets }: { assets: MediaAsset[] }) {
  const controller = useMediaController()!;
  const media = useMedia();
  const row = media.rows.ambience;
  if (!row) return null;
  return (
    <Card
      aria-label="Canal: Ambiente"
      className="media-channel"
      tone={row.status === 'playing' ? 'lit' : 'default'}
      title="Ambiente"
      actions={
        <>
          <StatusBadge row={row} />
          <Tip label="Ajuda: ambiente e trilha">Tocar um ambiente interrompe a música.</Tip>
        </>
      }
    >
      <div className="row-actions wrap">
        {row.status !== 'idle' && (
          <Button variant="secondary" onClick={() => void controller.stop('ambience')}>
            Parar
          </Button>
        )}
        <LoopToggle channel="ambience" row={row} />
        <VolumeSlider channel="ambience" row={row} title="Ambiente" />
      </div>
      <FadeSettings channel="ambience" row={row} title="Ambiente" />
      <AssetList
        assets={assets}
        activeId={row.status !== 'idle' ? row.asset_id : null}
        actionLabel="Tocar"
        onAction={(a) => void controller.playAmbience(a.id)}
      />
    </Card>
  );
}

function SfxBoard({ assets }: { assets: MediaAsset[] }) {
  const controller = useMediaController()!;
  return (
    <Card aria-label="Efeitos sonoros" className="media-channel" title="Efeitos">
      {assets.length === 0 ? (
        <p className="hint">Nenhum efeito ainda.</p>
      ) : (
        <div className="sfx-grid">
          {assets.map((a) => (
            <Button
              key={a.id}
              variant="secondary"
              size="sm"
              onClick={() => void controller.playSfx(a.id)}
            >
              {a.title}
            </Button>
          ))}
        </div>
      )}
      <AssetList assets={assets} activeId={null} actionLabel={null} onAction={() => {}} />
    </Card>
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
  const confirm = useConfirm();
  const controller = useMediaController();
  async function remove(a: MediaAsset) {
    if (!supabase) return;
    if (
      !(await confirm({
        title: `Apagar "${a.title}" da biblioteca?`,
        tone: 'danger',
        confirmLabel: 'Apagar',
      }))
    )
      return;
    await supabase.storage.from('media').remove([a.storage_path]);
    await supabase.from('media_assets').delete().eq('id', a.id);
    await controller?.refreshAssets();
  }
  if (assets.length === 0) return <p className="hint">Nenhum arquivo. Envie em “Enviar mídia”.</p>;
  return (
    <ul className="asset-list">
      {assets.map((a) => (
        <li key={a.id} className={a.id === activeId ? 'is-active' : ''}>
          <span className="asset-title">{a.title}</span>
          <span className="asset-len">{fmt(a.duration_ms)}</span>
          {actionLabel && (
            <Button
              variant="secondary"
              size="sm"
              aria-label={`${actionLabel} ${a.title}`}
              onClick={() => onAction(a)}
            >
              {actionLabel}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            aria-label={`Apagar ${a.title}`}
            onClick={() => void remove(a)}
          />
        </li>
      ))}
    </ul>
  );
}

function UploadCard() {
  const controller = useMediaController();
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
          .upload(path, file, { contentType: file.type, cacheControl: IMMUTABLE_CACHE });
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
      await controller?.refreshAssets();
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
    <Card
      as="form"
      tone="sunken"
      className="media-upload"
      onSubmit={submit}
      aria-label="Enviar mídia"
      title="Enviar mídia"
    >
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
          className="vg-file"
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
      <div>
        <Button type="submit" icon="plus" disabled={busy || files.length === 0}>
          {busy ? 'Enviando…' : 'Enviar'}
        </Button>
      </div>
    </Card>
  );
}
