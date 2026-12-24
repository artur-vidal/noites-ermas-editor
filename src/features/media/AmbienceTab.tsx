import { useState } from 'react';
import { Button, Card, Tip } from '../../ui';
import { cx } from '../../ui/cx';
import { Toggle } from '../../ui/LocalFirstInputs';
import { useMedia, useMediaController } from './mediaContext';
import { fmtTime } from './mediaFormat';
import {
  FadeSettings,
  GripButton,
  SearchField,
  StatusBadge,
  UploadStrip,
  VolumeSlider,
} from './mediaUi';
import { matchesSearch, normalizeSearch } from './library';
import { useLibrary, useLibrarySort, useRemoveAsset } from './useMediaLibrary';

/** Ambiente: plays at once for everyone (no waiting), loops by default. */
export function AmbienceTab() {
  const controller = useMediaController()!;
  const media = useMedia();
  const row = media.rows.ambience;
  const list = useLibrary('ambience');
  const remove = useRemoveAsset();
  const { ordered, draggingId, rowRef, handleProps } = useLibrarySort(list);
  const [query, setQuery] = useState('');
  const searching = normalizeSearch(query) !== '';
  const shown = ordered.filter((a) => matchesSearch(a.title, query));
  if (!row) return null;
  const current = list.find((a) => a.id === row.asset_id);
  const playing = row.status === 'playing';

  return (
    <>
      <Card
        aria-label="Canal: Ambiente"
        className="media-channel"
        tone={playing ? 'lit' : 'default'}
        eyebrow={playing ? 'No ar' : undefined}
        title="Ambiente"
        actions={
          <>
            <StatusBadge row={row} />
            <Tip label="Ajuda: ambiente e trilha">Tocar um ambiente interrompe a música.</Tip>
          </>
        }
      >
        <div className="amb-now">
          <p className="np-title">
            {current && row.status !== 'idle' ? current.title : 'Nada tocando'}
          </p>
          <label className="check">
            <Toggle checked={row.loop} onChecked={(v) => void controller.setLoop('ambience', v)} />
            <span>Loop</span>
          </label>
          <VolumeSlider
            value={row.volume}
            label="Volume do canal Ambiente"
            onValue={(v) => void controller.setGmVolume('ambience', v)}
          />
          {row.status === 'paused' && (
            <Button onClick={() => void controller.resumeAmbience()}>Continuar</Button>
          )}
          {row.status !== 'idle' && (
            <Button variant="secondary" onClick={() => void controller.stop('ambience')}>
              Parar
            </Button>
          )}
        </div>
        <FadeSettings channel="ambience" row={row} title="Ambiente" />
      </Card>

      <Card aria-label="Lista de ambientes" className="media-channel" title="Ambientes">
        {list.length > 0 && (
          <SearchField value={query} onChange={setQuery} label="Buscar ambiente" />
        )}
        {list.length === 0 ? (
          <p className="hint">Nenhum ambiente ainda. Envie abaixo.</p>
        ) : (
          <div className="lib-list">
            {shown.length === 0 && <p className="hint lib-none">Nada encontrado.</p>}
            {shown.map((a) => {
              const on = row.status !== 'idle' && row.asset_id === a.id;
              return (
                <div
                  key={a.id}
                  ref={rowRef(a.id)}
                  className={cx('lib-row', on && 'is-on', draggingId === a.id && 'is-dragging')}
                >
                  <GripButton title={a.title} disabled={searching} {...handleProps(a.id)} />
                  <span className="lib-name">{a.title}</span>
                  <span className="media-len">{fmtTime(a.duration_ms)}</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Tocar ${a.title}`}
                    disabled={on && playing}
                    onClick={() => void controller.playAmbience(a.id)}
                  >
                    {on && playing ? 'Tocando' : 'Tocar'}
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
      <UploadStrip kind="ambience" />
    </>
  );
}
