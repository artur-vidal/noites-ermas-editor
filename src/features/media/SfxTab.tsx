import { useRef } from 'react';
import { Button, Card, Icon } from '../../ui';
import { cx } from '../../ui/cx';
import { ms, useFlip } from '../../ui/motion';
import { DURATION } from '../../ui/motion/tokens';
import { useMedia, useMediaController } from './mediaContext';
import { UploadStrip, VolumeSlider } from './mediaUi';
import { useDragSort } from './useDragSort';
import { useLibrary, useRemoveAsset } from './useMediaLibrary';

/**
 * Efeitos: a grid of equal blocks. Click plays for everyone; drag swaps places (Alt + arrows
 * by keyboard); on hover, the eye plays it for the GM alone and the bin deletes it.
 */
export function SfxTab() {
  const controller = useMediaController()!;
  const media = useMedia();
  const list = useLibrary('sfx');
  const remove = useRemoveAsset();
  const byId = new Map(list.map((a) => [a.id, a]));
  const { order, draggingId, itemRef, handleProps } = useDragSort({
    ids: list.map((a) => a.id),
    onReorder: (ids) => void controller.reorderAssets(ids),
    layout: 'grid',
  });
  const flipRef = useFlip(order.join('|'), { skip: draggingId });
  const glows = useRef(new Map<string, HTMLElement>());

  /** A short glow on the block that was played (opacity only). */
  function flash(id: string) {
    const el = glows.current.get(id);
    const time = ms(DURATION.moment);
    if (!el || time <= 0 || typeof el.animate !== 'function') return;
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: time, easing: 'ease-out' });
  }

  return (
    <>
      <Card aria-label="Efeitos sonoros" className="media-channel" title="Efeitos">
        <div className="sfx-head">
          <VolumeSlider
            value={media.sfxVolume}
            label="Volume dos efeitos"
            onValue={(v) => controller.setSfxVolume(v)}
          />
          <Button variant="secondary" icon="stop" onClick={() => void controller.stopAllSfx()}>
            Parar efeitos
          </Button>
        </div>
        {list.length === 0 ? (
          <p className="hint">Nenhum efeito ainda. Envie abaixo.</p>
        ) : (
          <div className="sfx-board">
            {order.map((id) => {
              const a = byId.get(id);
              if (!a) return null;
              return (
                <div
                  key={id}
                  ref={(el) => {
                    itemRef(id)(el);
                    flipRef(id)(el);
                  }}
                  className={cx('sfx-cell', draggingId === id && 'is-dragging')}
                >
                  <button
                    type="button"
                    className="sfx-tile"
                    aria-label={`Tocar ${a.title}`}
                    aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                    {...handleProps(id)}
                    onClick={() => {
                      flash(id);
                      void controller.playSfx(id);
                    }}
                  >
                    <span
                      className="sfx-glow"
                      aria-hidden="true"
                      ref={(el) => {
                        if (el) glows.current.set(id, el);
                        else glows.current.delete(id);
                      }}
                    />
                    <span className="sfx-name">{a.title}</span>
                  </button>
                  <span className="sfx-acts">
                    <button
                      type="button"
                      className="media-ib"
                      aria-label={`Ouvir ${a.title} só para você`}
                      title="Ouvir só para você"
                      onClick={() => void controller.previewSfx(id)}
                    >
                      <Icon name="eye" size={16} />
                    </button>
                    <button
                      type="button"
                      className="media-ib"
                      aria-label={`Apagar ${a.title}`}
                      title="Apagar"
                      onClick={() => void remove(a)}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <UploadStrip kind="sfx" />
    </>
  );
}
