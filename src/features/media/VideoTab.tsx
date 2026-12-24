import { useState } from 'react';
import { Button, Card } from '../../ui';
import { cx } from '../../ui/cx';
import { useFlip } from '../../ui/motion';
import { useMedia, useMediaController } from './mediaContext';
import { fmtTime } from './mediaFormat';
import {
  MoveButtons,
  ReadyList,
  SearchField,
  StartButtons,
  StatusBadge,
  UploadStrip,
  VolumeSlider,
} from './mediaUi';
import { matchesSearch, normalizeSearch } from './library';
import { useLibrary, useMoveAsset, useRemoveAsset } from './useMediaLibrary';

/** Cutscenes: everyone loads, the GM starts; music and ambience stop (or pause) meanwhile. */
export function VideoTab() {
  const controller = useMediaController()!;
  const media = useMedia();
  const row = media.rows.video;
  const musicRow = media.rows.music;
  const list = useLibrary('video');
  const music = useLibrary('music');
  const move = useMoveAsset(list);
  const remove = useRemoveAsset();
  const flipRef = useFlip(list.map((a) => a.id).join('|'));
  const [query, setQuery] = useState('');
  const searching = normalizeSearch(query) !== '';
  const shown = list.filter((a) => matchesSearch(a.title, query));
  const [withMusic, setWithMusic] = useState('');
  const [pauseAudio, setPauseAudio] = useState(false);
  if (!row) return null;
  const current = list.find((a) => a.id === row.asset_id);
  const linked = musicRow?.start_with === 'video' && musicRow.status === 'preparing';
  const playing = row.status === 'playing';

  return (
    <>
      <Card
        aria-label="Canal: Cutscenes"
        className="media-channel"
        tone={playing ? 'lit' : 'default'}
        eyebrow={row.status === 'preparing' ? 'Carregando em todos' : playing ? 'No ar' : undefined}
        title="Cutscene"
        actions={<StatusBadge row={row} />}
      >
        <p className="np-title">
          {current && row.status !== 'idle' ? current.title : 'Nenhuma cutscene'}
        </p>
        {row.status === 'preparing' && (
          <>
            <ReadyList channel="video" row={row} />
            {linked && musicRow && (
              <ReadyList channel="music" row={musicRow} label="Quem já carregou a música" />
            )}
            <StartButtons channel="video" />
          </>
        )}
        {(playing || row.status === 'paused') && (
          <div className="row-actions wrap">
            {playing ? (
              <Button onClick={() => void controller.pause('video')}>Pausar</Button>
            ) : (
              <Button onClick={() => void controller.startNow('video')}>Continuar</Button>
            )}
            <Button variant="secondary" onClick={() => void controller.stop('video')}>
              Parar
            </Button>
          </div>
        )}
        <VolumeSlider
          value={row.volume}
          label="Volume do canal Cutscenes"
          onValue={(v) => void controller.setGmVolume('video', v)}
        />
        <div className="cut-opts">
          <label className="cut-music">
            <span className="label">Música junto (começa com a cutscene e continua depois)</span>
            <select
              className="input"
              value={withMusic}
              onChange={(e) => setWithMusic(e.target.value)}
            >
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
                checked={pauseAudio}
                onChange={(e) => setPauseAudio(e.target.checked)}
              />
              <span>Pausar música e ambiente em vez de parar</span>
            </label>
          )}
        </div>
      </Card>

      <Card aria-label="Lista de cutscenes" className="media-channel" title="Cutscenes">
        {list.length > 0 && (
          <SearchField value={query} onChange={setQuery} label="Buscar cutscene" />
        )}
        {list.length === 0 ? (
          <p className="hint">Nenhuma cutscene ainda. Envie abaixo.</p>
        ) : (
          <div className="lib-list">
            {shown.length === 0 && <p className="hint lib-none">Nada encontrado.</p>}
            {shown.map((a) => {
              const i = list.indexOf(a);
              const on = row.status !== 'idle' && row.asset_id === a.id;
              return (
                <div key={a.id} ref={flipRef(a.id)} className={cx('lib-row', on && 'is-on')}>
                  <MoveButtons
                    title={a.title}
                    index={i}
                    count={list.length}
                    disabled={searching}
                    onMove={(to) => move(a.id, to)}
                  />
                  <span className="lib-name">{a.title}</span>
                  <span className="media-len">{fmtTime(a.duration_ms)}</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Exibir ${a.title}`}
                    disabled={on}
                    onClick={() =>
                      void controller.prepareVideo(
                        a.id,
                        withMusic || null,
                        !withMusic && !pauseAudio,
                      )
                    }
                  >
                    {on ? (row.status === 'preparing' ? 'Carregando' : 'Exibindo') : 'Exibir'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    aria-label={`Apagar ${a.title}`}
                    onClick={() => void remove(a)}
                  />
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <UploadStrip kind="video" />
    </>
  );
}
