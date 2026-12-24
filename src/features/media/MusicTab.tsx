import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button, Card, Icon, Tip } from '../../ui';
import { cx } from '../../ui/cx';
import { useFlip } from '../../ui/motion';
import { SEEK_END_MARGIN_MS } from './commands';
import type { MediaAsset } from './controller';
import { useMedia, useMediaController } from './mediaContext';
import { areaItem, areasOf, describeItem, fmtTime, isPlayable, trackBounds } from './mediaFormat';
import {
  FadeSettings,
  MoveButtons,
  ReadyList,
  StartButtons,
  StatusBadge,
  UploadStrip,
  VolumeSlider,
} from './mediaUi';
import { pointsPath } from './mediaRoutes';
import { itemRange, nextItem, positionAt, type LoopMode } from './timeline';
import { useDragSort } from './useDragSort';
import { useLibrary, useMoveAsset, useRemoveAsset } from './useMediaLibrary';
import { Equalizer, LiveTime, PointsMap, WaveProgress } from './Waveform';

/** Música: the player, the queue and the library ("Editar pontos" opens the editor's page). */
export function MusicTab() {
  return (
    <>
      <div className="music-top">
        <PlayerCard />
        <QueueCard />
      </div>
      <LibraryCard />
      <UploadStrip kind="music" />
    </>
  );
}

/** Why a track can't play: the Início or the Fim went past some of its points. */
const BLOCKED_TEXT =
  'Não toca: há pontos fora do trecho entre Início e Fim. Apague-os ou mova o Início/Fim no editor de pontos.';

const LOOP_NEXT: Record<LoopMode, LoopMode> = { off: 'queue', queue: 'one', one: 'off' };
const LOOP_LABEL: Record<LoopMode, string> = {
  off: 'Loop: desligado',
  queue: 'Loop: repetir a fila',
  one: 'Loop: repetir esta música',
};

/** The music-app loop button: grey (off), lit (the queue), lit with a "1" (this item). */
function LoopButton({ mode, onChange }: { mode: LoopMode; onChange: (m: LoopMode) => void }) {
  return (
    <button
      type="button"
      className={cx('tp tp-loop', mode !== 'off' && 'is-on')}
      aria-label={LOOP_LABEL[mode]}
      title={LOOP_LABEL[mode]}
      onClick={() => onChange(LOOP_NEXT[mode])}
    >
      <Icon name="repeat" size={18} />
      {mode === 'one' && (
        <span className="tp-one" aria-hidden="true">
          1
        </span>
      )}
    </button>
  );
}

function TransportButton({
  icon,
  label,
  main,
  disabled,
  onClick,
}: {
  icon: 'play' | 'pause' | 'stop' | 'next';
  label: string;
  main?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cx('tp', main && 'tp-main', icon === 'play' && 'is-play')}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={main ? 24 : 18} />
    </button>
  );
}

function PlayerCard() {
  const controller = useMediaController()!;
  const media = useMedia();
  const row = media.rows.music;
  // What is heard now: the next queue item is committed a moment before it takes over.
  const heard = media.musicHeard ?? row;
  const asset = heard?.asset_id ? media.assets.find((a) => a.id === heard.asset_id) : undefined;
  const assetId = asset?.id;
  const hasPeaks = Boolean(asset?.peaks);
  useEffect(() => {
    if (assetId && !hasPeaks) void controller.ensurePeaks(assetId);
  }, [controller, assetId, hasPeaks]);
  if (!row || !heard) return null;

  const playing = row.status === 'playing';
  const active = playing || row.status === 'paused';
  const upNext = nextItem(row, (id) => {
    const a = media.assets.find((x) => x.id === id);
    return !a || isPlayable(a);
  });
  const next = upNext ? media.assets.find((a) => a.id === upNext.asset_id) : undefined;
  const duration = asset?.duration_ms ?? null;
  const { start, end } = itemRange(heard, duration);
  const position = () => positionAt(heard, controller.clock.now(), duration).positionMs;
  const dim =
    (heard.to_ms !== null || (heard.from_ms ?? 0) > 0) && duration
      ? { from: start / duration, to: (end ?? duration) / duration }
      : null;
  const waitsForVideo = row.start_with === 'video' && row.status === 'preparing';

  return (
    <Card
      aria-label="Canal: Música"
      className="media-channel music-player"
      tone={playing ? 'lit' : 'default'}
      eyebrow={playing ? 'No ar' : undefined}
      title="Música"
      actions={
        <>
          <StatusBadge row={row} />
          <Tip label="Ajuda: um som por vez">Tocar uma música interrompe o ambiente.</Tip>
        </>
      }
    >
      <div className="np">
        <p className="np-title">{asset && row.status !== 'idle' ? asset.title : 'Nada tocando'}</p>
        <p className="small np-sub">
          {asset && row.status !== 'idle'
            ? `${describeItem(asset, heard.from_ms, heard.to_ms)}${next && heard === row ? ` · depois: ${next.title}` : ''}`
            : row.queue.length > 0
              ? `${row.queue.length} na fila`
              : 'Escolha uma música na biblioteca.'}
        </p>
      </div>

      {row.status === 'preparing' &&
        (waitsForVideo ? (
          <p className="hint">Começa junto com a cutscene.</p>
        ) : (
          <>
            <ReadyList channel="music" row={row} />
            <StartButtons channel="music" />
          </>
        ))}
      {row.start_with === 'video' && playing && (
        <p className="hint">Começou com a cutscene e continua depois dela.</p>
      )}

      {active && asset && (
        <div className="np-progress">
          <div className="np-times">
            <LiveTime value={position} running={playing} />
            <span>{fmtTime(end ?? duration)}</span>
          </div>
          <WaveProgress
            peaks={asset.peaks}
            progress={() => (duration ? position() / duration : 0)}
            running={playing}
            dim={dim}
            label={`Ondas de ${asset.title}`}
            seek={
              duration
                ? {
                    durationMs: duration,
                    minMs: start,
                    maxMs: Math.max(start, (end ?? duration) - SEEK_END_MARGIN_MS),
                    onSeek: (ms) => void controller.seekMusic(ms),
                  }
                : null
            }
          />
        </div>
      )}

      <div className="transport">
        {row.status !== 'preparing' && (
          <>
            <TransportButton
              icon="stop"
              label="Parar"
              disabled={row.status === 'idle'}
              onClick={() => void controller.stop('music')}
            />
            {playing ? (
              <TransportButton
                main
                icon="pause"
                label="Pausar"
                onClick={() => void controller.pause('music')}
              />
            ) : row.status === 'paused' ? (
              <TransportButton
                main
                icon="play"
                label="Continuar"
                onClick={() => void controller.startNow('music')}
              />
            ) : (
              <TransportButton
                main
                icon="play"
                label="Tocar a fila"
                disabled={row.queue.length === 0}
                onClick={() => void controller.playQueue()}
              />
            )}
            <TransportButton
              icon="next"
              label="Próxima da fila"
              disabled={!upNext || row.status === 'idle'}
              onClick={() => void controller.next()}
            />
          </>
        )}
        <LoopButton mode={row.loop_mode} onChange={(m) => void controller.setLoopMode(m)} />
        <VolumeSlider
          value={row.volume}
          label="Volume do canal Música"
          onValue={(v) => void controller.setGmVolume('music', v)}
        />
      </div>
      <FadeSettings channel="music" row={row} title="Música" transition />
    </Card>
  );
}

function QueueCard() {
  const controller = useMediaController()!;
  const media = useMedia();
  const music = media.rows.music;
  const heard = media.musicHeard ?? music;
  const queue = music?.queue ?? [];
  /** The queue item heard now (or loading for everyone, before "Começar"). */
  const currentId = heard && heard.status !== 'idle' ? heard.queue_current : null;
  const byId = new Map(queue.map((q) => [q.id, q]));
  const { order, draggingId, itemRef, handleProps } = useDragSort({
    ids: queue.map((q) => q.id),
    onReorder: (ids) => void controller.reorderQueue(ids),
    layout: 'list',
  });
  const flipRef = useFlip(order.join('|'), { skip: draggingId });

  return (
    <Card
      aria-label="Fila de reprodução"
      className="media-channel music-queue"
      title="Fila"
      eyebrow={
        queue.length > 0 ? `${queue.length} ${queue.length === 1 ? 'item' : 'itens'}` : undefined
      }
    >
      {queue.length === 0 ? (
        <p className="hint queue-empty">
          Nada na fila. Use <Icon name="queue" size={16} label="pôr na fila" /> na biblioteca ou nos
          pontos.
        </p>
      ) : (
        <ol className="queue-list" aria-label="Fila">
          {order.map((id) => {
            const q = byId.get(id);
            if (!q) return null;
            const asset = media.assets.find((a) => a.id === q.asset_id);
            const title = asset?.title ?? '—';
            const what = describeItem(asset, q.from_ms, q.to_ms);
            const isCurrent = id === currentId;
            const blocked = asset ? !isPlayable(asset) : false;
            const loadingHere = isCurrent && heard?.status === 'preparing';
            const length =
              (q.to_ms ?? asset?.duration_ms ?? null) === null
                ? null
                : (q.to_ms ?? asset!.duration_ms!) - (q.from_ms ?? 0);
            return (
              <li
                key={id}
                ref={(el) => {
                  itemRef(id)(el);
                  flipRef(id)(el);
                }}
                className={cx(
                  'queue-row',
                  isCurrent && 'is-current',
                  draggingId === id && 'is-dragging',
                )}
                aria-current={isCurrent || undefined}
              >
                <button
                  type="button"
                  className="media-ib grip"
                  aria-label={`Arrastar ${title} (setas mudam a posição)`}
                  {...handleProps(id)}
                >
                  <Icon name="grip" size={18} />
                </button>
                <button
                  type="button"
                  className="queue-two"
                  aria-label={
                    isCurrent
                      ? `${title}, ${what}: ${loadingHere ? 'carregando' : 'tocando agora'}`
                      : `Tocar agora: ${title}, ${what}`
                  }
                  title={isCurrent ? undefined : blocked ? BLOCKED_TEXT : 'Tocar agora'}
                  disabled={isCurrent || blocked}
                  onClick={() => void controller.playQueued(id)}
                >
                  <span className="queue-title">{title}</span>
                  <small className={cx(blocked && 'media-warn')}>
                    {blocked
                      ? `${what} · não toca (pontos fora)`
                      : loadingHere
                        ? `${what} · carregando`
                        : what}
                  </small>
                </button>
                {isCurrent ? (
                  heard?.status === 'playing' && <Equalizer />
                ) : (
                  <span className="queue-play" aria-hidden="true">
                    <Icon name="play" size={16} />
                  </span>
                )}
                <span className="media-len">{fmtTime(length)}</span>
                <button
                  type="button"
                  className="media-ib"
                  aria-label={`Tirar ${title} da fila`}
                  onClick={() => void controller.dequeue(id)}
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {queue.length > 0 && (
        <div className="queue-foot">
          <Button variant="ghost" size="sm" onClick={() => void controller.clearQueue()}>
            Limpar fila
          </Button>
        </div>
      )}
    </Card>
  );
}

function LibraryCard() {
  const controller = useMediaController()!;
  const media = useMedia();
  const list = useLibrary('music');
  const move = useMoveAsset(list);
  const remove = useRemoveAsset();
  const [open, setOpen] = useState<string | null>(null);
  const flipRef = useFlip(`${list.map((a) => a.id).join('|')}#${open}`);
  const row = media.musicHeard ?? media.rows.music;

  return (
    <Card aria-label="Biblioteca de músicas" className="media-channel" title="Biblioteca">
      {list.length === 0 ? (
        <p className="hint">Nenhuma música ainda. Envie abaixo.</p>
      ) : (
        <div className="lib-list">
          {list.map((a, i) => {
            const current = row && row.status !== 'idle' && row.asset_id === a.id;
            const isOpen = open === a.id;
            const blocked = !isPlayable(a);
            return (
              <Fragment key={a.id}>
                <div
                  ref={flipRef(a.id)}
                  className={cx('lib-row', current && 'is-on', isOpen && 'is-open')}
                >
                  <MoveButtons
                    title={a.title}
                    index={i}
                    count={list.length}
                    onMove={(to) => move(a.id, to)}
                  />
                  <button
                    type="button"
                    className="lib-title"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : a.id)}
                  >
                    <Icon name="chevron-right" size={16} className="lib-chev" />
                    <span className="lib-name">{a.title}</span>
                  </button>
                  {blocked ? (
                    <span className="small lib-meta media-warn" title={BLOCKED_TEXT}>
                      <Icon name="alert" size={14} /> pontos fora
                    </span>
                  ) : (
                    a.points.length > 0 && (
                      <span className="note lib-meta">
                        {a.points.length} {a.points.length === 1 ? 'ponto' : 'pontos'}
                      </span>
                    )
                  )}
                  <span className="media-len">{fmtTime(a.duration_ms)}</span>
                  <button
                    type="button"
                    className="media-ib"
                    aria-label={`Pôr ${a.title} na fila`}
                    title={blocked ? BLOCKED_TEXT : 'Pôr na fila'}
                    disabled={blocked}
                    onClick={() => void controller.enqueue(a.id)}
                  >
                    <Icon name="queue" size={18} />
                  </button>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Tocar ${a.title}`}
                    title={blocked ? BLOCKED_TEXT : undefined}
                    disabled={current || blocked}
                    onClick={() => void controller.prepareMusic(a.id)}
                  >
                    {current ? (row.status === 'preparing' ? 'Carregando' : 'Tocando') : 'Tocar'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    aria-label={`Apagar ${a.title}`}
                    onClick={() => void remove(a)}
                  />
                </div>
                {isOpen && (
                  <div ref={flipRef(`${a.id}#points`)} className="lib-points">
                    <PointsPanel asset={a} />
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/** Under an open library row: the track's points and areas, to play or queue. */
/** The editor's page for this track, as a link styled like a small button. */
function EditPointsLink({ asset, label }: { asset: MediaAsset; label: string }) {
  return (
    <Link to={pointsPath(asset.id)} className="vg-btn vg-btn-secondary vg-btn-sm">
      <Icon name="flag" size={16} />
      <span className="vg-btn-label">{label}</span>
    </Link>
  );
}

function PointsPanel({ asset }: { asset: MediaAsset }) {
  const controller = useMediaController()!;
  const hasPeaks = Boolean(asset.peaks);
  useEffect(() => {
    if (!hasPeaks) void controller.ensurePeaks(asset.id);
  }, [controller, asset.id, hasPeaks]);

  if (asset.points.length === 0) {
    return (
      <div className="pgrp">
        <span className="small pnone">Nenhum ponto nesta música.</span>
        <EditPointsLink asset={asset} label="Marcar pontos" />
      </div>
    );
  }
  const { start, end } = trackBounds(asset);
  const areas = areasOf(asset.points, end, start);
  const blocked = !isPlayable(asset);
  return (
    <>
      <PointsMap
        peaks={asset.peaks}
        durationMs={asset.duration_ms}
        points={asset.points}
        label={`Pontos em ${asset.title}: ${asset.points.map((p) => `${p.name} ${fmtTime(p.ms)}`).join(', ')}`}
      />
      {blocked && (
        <p className="small media-warn" role="alert">
          <Icon name="alert" size={14} /> {BLOCKED_TEXT}
        </p>
      )}
      <div className="pgrp">
        <span className="note plab">começar de</span>
        <div className="pchips">
          {asset.points.map((p) => (
            <span key={p.id} className="pchip">
              <button
                type="button"
                className="pchip-go"
                aria-label={`Tocar ${asset.title} a partir de ${p.name}`}
                disabled={blocked}
                onClick={() =>
                  void controller.prepareMusic(asset.id, { from_ms: p.ms, to_ms: null })
                }
              >
                <Icon name="play" size={14} />
                <span>{p.name}</span>
                <time>{fmtTime(p.ms)}</time>
              </button>
              <button
                type="button"
                className="media-ib"
                aria-label={`Pôr ${asset.title} na fila a partir de ${p.name}`}
                disabled={blocked}
                onClick={() => void controller.enqueue(asset.id, { from_ms: p.ms, to_ms: null })}
              >
                <Icon name="queue" size={16} />
              </button>
            </span>
          ))}
        </div>
      </div>
      {areas.length > 0 && (
        <div className="pgrp">
          <span className="note plab">áreas</span>
          <div className="pchips">
            {areas.map(({ from, to }) => {
              const name = `${from.name} → ${to.name}`;
              const item = areaItem({ from, to });
              return (
                <span key={`${from.id}-${to.id}`} className="pchip is-area">
                  <button
                    type="button"
                    className="pchip-go"
                    aria-label={`Tocar a área ${name} de ${asset.title}`}
                    disabled={blocked}
                    onClick={() => void controller.prepareMusic(asset.id, item)}
                  >
                    <Icon name="play" size={14} />
                    <span>{name}</span>
                    <time>{fmtTime(to.ms - from.ms)}</time>
                  </button>
                  <button
                    type="button"
                    className="media-ib"
                    aria-label={`Pôr na fila a área ${name} de ${asset.title}`}
                    disabled={blocked}
                    onClick={() => void controller.enqueue(asset.id, item)}
                  >
                    <Icon name="queue" size={16} />
                  </button>
                </span>
              );
            })}
          </div>
        </div>
      )}
      <div>
        <EditPointsLink asset={asset} label="Editar pontos" />
      </div>
    </>
  );
}
