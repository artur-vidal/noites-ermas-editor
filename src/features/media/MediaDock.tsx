import { useEffect, useState } from 'react';
import { Button, Icon } from '../../ui';
import type { AudioChannel } from './audioEngine';
import { useMedia, useMediaController } from './mediaContext';
import { Equalizer } from './Waveform';
import './media.css';

const CHANNELS: { key: AudioChannel; label: string }[] = [
  { key: 'music', label: 'Música' },
  { key: 'ambience', label: 'Ambiente' },
  { key: 'sfx', label: 'Efeitos' },
  { key: 'video', label: 'Cutscenes' },
];

/**
 * Bottom-left dock, beside the bookmarks: join the session (unlocks audio), what is playing,
 * and personal volumes. It slides up when it appears; the panel opens above it.
 */
export function MediaDock() {
  const controller = useMediaController();
  const media = useMedia();
  const [open, setOpen] = useState(false);
  const [joining, setJoining] = useState(false);
  if (!controller) return null;

  const titleOf = (id: string | null | undefined) =>
    media.assets.find((a) => a.id === id)?.title ?? '—';
  // While a new music loads, the one still sounding is what the dock shows: nothing hints
  // that something else is about to play.
  const music = media.musicBefore ?? media.rows.music;
  const ambience = media.rows.ambience;
  const somethingOn = [music, ambience, media.rows.video].some((r) => r && r.status !== 'idle');
  const playing = music?.status === 'playing';
  /** Which channels are sounding now: an equalizer beside their volume. */
  const sounding: Record<AudioChannel, boolean> = {
    music: playing,
    ambience: ambience?.status === 'playing',
    sfx: media.sfxPlaying > 0,
    video: media.rows.video?.status === 'playing',
  };

  async function join() {
    setJoining(true);
    try {
      await controller!.join();
    } finally {
      setJoining(false);
    }
  }

  if (!media.joined) {
    return (
      <div className={`media-dock is-join ${somethingOn ? 'attention' : ''}`}>
        <Button icon="volume" disabled={joining} onClick={() => void join()}>
          {joining ? 'Entrando…' : 'Entrar na sessão'}
        </Button>
        {somethingOn && <span className="note media-dock-hint">o mestre está tocando algo</span>}
      </div>
    );
  }

  return (
    <div className="media-dock" aria-label="Som da sessão">
      {open && (
        <div className="media-dock-panel">
          <div className="media-dock-head">
            <p className="small media-dock-now">
              Música: <b>{playing ? titleOf(music?.asset_id) : 'parada'}</b>
              <br />
              Ambiente:{' '}
              <b>{ambience?.status === 'playing' ? titleOf(ambience.asset_id) : 'parado'}</b>
            </p>
            <Button
              variant="ghost"
              size="sm"
              icon="logout"
              title="Sair da sessão de som: o som para só neste aparelho"
              aria-label="Sair da sessão de som"
              onClick={() => {
                setOpen(false);
                void controller.leave();
              }}
            >
              Sair
            </Button>
          </div>
          {CHANNELS.map((c) => (
            <label key={c.key} className="vol">
              <span className="field-label media-dock-label">
                {c.label}
                {sounding[c.key] && <Equalizer />}
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={media.localVolume[c.key]}
                aria-label={`Volume: ${c.label}`}
                onChange={(e) => controller.setLocalVolume(c.key, Number(e.target.value))}
              />
            </label>
          ))}
          <p className="small media-dock-muted">O volume vale só para você.</p>
          {playing && <SyncReadout />}
        </div>
      )}
      <button
        type="button"
        className={`media-dock-toggle ${playing ? 'is-playing' : ''}`}
        aria-expanded={open}
        aria-label={playing ? `Som da sessão: ${titleOf(music?.asset_id)}` : 'Som da sessão'}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="media-dock-icon">
          <Icon name="media" size={18} />
        </span>
        <span className="media-dock-title">
          {playing ? titleOf(music?.asset_id) : 'Som da sessão'}
        </span>
        <Icon name={open ? 'close' : 'volume'} size={16} />
      </button>
      {media.error && <p className="field-error">{media.error}</p>}
    </div>
  );
}

/** How closely this device follows the shared timeline (refreshed every second). */
function SyncReadout() {
  const controller = useMediaController()!;
  const [info, setInfo] = useState(() => controller.debugPosition('music'));
  useEffect(() => {
    const id = setInterval(() => setInfo(controller.debugPosition('music')), 1000);
    return () => clearInterval(id);
  }, [controller]);
  const sync = info.sync;
  if (!sync || sync.drift === null) return null;
  const ms = Math.round(sync.drift);
  return (
    <p
      className="small media-dock-muted"
      title="Diferença para o relógio comum e ajuste de velocidade deste aparelho"
    >
      Sincronia: {ms > 0 ? '+' : ''}
      {ms} ms · velocidade {((sync.rate - 1) * 100).toFixed(2)}% · relógio ±
      {Number.isFinite(info.clockError) ? Math.round(info.clockError) : '…'} ms
      {sync.resyncs > 0 && ` · ${sync.resyncs} saltos`}
    </p>
  );
}
