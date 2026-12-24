import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router';
import { Button, Card, Icon, useConfirm } from '../../ui';
import { cx } from '../../ui/cx';
import { useFlip } from '../../ui/motion';
import type { MediaAsset, MediaFolder } from './controller';
import {
  moveInList,
  musicTree,
  normalizeSearch,
  rootAfterDeleting,
  rootKey,
  searchTree,
  type RootItem,
} from './library';
import { useMedia, useMediaController } from './mediaContext';
import { areaItem, areasOf, fmtTime, isPlayable, trackBounds } from './mediaFormat';
import { pointsPath } from './mediaRoutes';
import { MoveButtons, SearchField } from './mediaUi';
import { useLibrary, useMoveAsset, useRemoveAsset } from './useMediaLibrary';
import { Equalizer, PointsMap } from './Waveform';

/** Why a track can't play: the Início or the Fim went past some of its points. */
export const BLOCKED_TEXT =
  'Não toca: há pontos fora do trecho entre Início e Fim. Apague-os ou mova o Início/Fim no editor de pontos.';

/** Drop target of the root (folder targets are their ids). */
const ROOT = 'root';
const OPEN_KEY = 'vg-music-folders-open';

/** Which folders are open: a convenience remembered in this browser only. */
function useOpenFolders() {
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  const set = useCallback((id: string, on: boolean) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify([...next]));
      } catch {
        // storage unavailable: kept for this visit only
      }
      return next;
    });
  }, []);
  return [open, set] as const;
}

/**
 * Dragging a track (by its grip) onto a folder puts it in that folder; onto the root, takes it
 * out. The row follows the pointer by transform; whatever is under the pointer with a
 * `data-drop` is the target.
 */
function useTrackDrag(onDrop: (assetId: string, target: string) => void) {
  const [drag, setDrag] = useState<{ id: string; over: string | null } | null>(null);
  const start = (e: ReactPointerEvent<HTMLButtonElement>, assetId: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const row = e.currentTarget.closest<HTMLElement>('.lib-row');
    const y0 = e.clientY;
    const scroll0 = window.scrollY;
    let x = e.clientX;
    let y = e.clientY;
    let moved = false;
    let over: string | null = null;
    let frame = 0;
    /** Follows the pointer (and the page, when it scrolls) and finds the target under it. */
    const update = () => {
      if (row) row.style.transform = `translateY(${y - y0 + window.scrollY - scroll0}px)`;
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
      const next = el?.dataset.drop ?? null;
      if (next !== over) {
        over = next;
        setDrag({ id: assetId, over });
      }
    };
    /** Near the top or bottom of the window the page scrolls, so far folders can be reached. */
    const edgeScroll = () => {
      const edge = 64;
      const speed =
        y < edge
          ? -(edge - y) / 3
          : y > window.innerHeight - edge
            ? (y - (window.innerHeight - edge)) / 3
            : 0;
      if (speed !== 0) {
        window.scrollBy(0, speed);
        update();
      }
      frame = requestAnimationFrame(edgeScroll);
    };
    const move = (ev: PointerEvent) => {
      x = ev.clientX;
      y = ev.clientY;
      if (!moved && Math.abs(y - y0) < 4) return;
      if (!moved) {
        moved = true;
        setDrag({ id: assetId, over: null });
        frame = requestAnimationFrame(edgeScroll);
      }
      update();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      cancelAnimationFrame(frame);
      if (row) row.style.transform = '';
      setDrag(null);
      if (moved && over !== null) onDrop(assetId, over);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  return { drag, start };
}

/**
 * The music library: a root with folders and loose tracks (arrows move them in the root),
 * folders with their tracks (arrows move them inside). Tracks go into a folder by dragging
 * their grip onto it, or with the "mover para" menu. A search filters it all.
 */
export function LibraryCard() {
  const controller = useMediaController()!;
  const media = useMedia();
  const confirm = useConfirm();
  const tracks = useLibrary('music');
  const remove = useRemoveAsset();
  const [query, setQuery] = useState('');
  const [openTrack, setOpenTrack] = useState<string | null>(null);
  const [openFolders, setFolderOpen] = useOpenFolders();
  const [renaming, setRenaming] = useState<string | null>(null);
  const searching = normalizeSearch(query) !== '';
  const tree = musicTree(tracks, media.folders);
  const shown = searchTree(tree, query);
  const row = media.musicHeard ?? media.rows.music;
  const playingId = row && row.status !== 'idle' ? row.asset_id : null;
  const { drag, start } = useTrackDrag((assetId, target) => {
    const folderId = target === ROOT ? null : target;
    void controller.moveToFolder(assetId, folderId);
    if (folderId) setFolderOpen(folderId, true);
  });
  const flipRef = useFlip(
    `${shown.map((i) => (i.kind === 'folder' ? `${rootKey(i)}[${openFolders.has(i.folder.id)}:${i.tracks.map((t) => t.id).join(',')}]` : rootKey(i))).join('|')}#${openTrack}`,
    { skip: drag ? `t:${drag.id}` : null },
  );

  const rootOrder = (items: RootItem[]) =>
    items.map((i) =>
      i.kind === 'folder' ? { id: i.folder.id, folder: true } : { id: i.asset.id, folder: false },
    );
  const moveRoot = (from: number, to: number) =>
    void controller.reorderRoot(rootOrder(moveInList(tree, from, to)));

  async function newFolder() {
    const id = await controller.createFolder('Nova pasta');
    if (!id) return;
    setFolderOpen(id, true);
    setRenaming(id);
  }

  async function deleteFolder(folder: MediaFolder) {
    if (
      !(await confirm({
        title: `Apagar a pasta "${folder.name}"?`,
        body: 'As músicas dela voltam para a raiz, no lugar da pasta.',
        tone: 'danger',
        confirmLabel: 'Apagar pasta',
      }))
    )
      return;
    void controller.deleteFolder(folder.id, rootAfterDeleting(tree, folder.id));
  }

  /** The container a track is dragged from: no highlight there (nothing would change). */
  const dragFrom = drag ? (tracks.find((t) => t.id === drag.id)?.folder_id ?? ROOT) : null;
  const isDrop = (target: string) => drag !== null && drag.over === target && dragFrom !== target;

  /** A track of the root (`siblings` null) or of a folder (its tracks, for its arrows). */
  const trackRow = (
    a: MediaAsset,
    index: number,
    count: number,
    folder: MediaFolder | null,
    siblings: MediaAsset[] | null,
  ) => (
    <TrackRow
      key={a.id}
      asset={a}
      folder={folder}
      folders={media.folders}
      index={index}
      count={count}
      searching={searching}
      open={openTrack === a.id}
      playing={playingId === a.id}
      preparing={playingId === a.id && row?.status === 'preparing'}
      dragging={drag?.id === a.id}
      flipRef={flipRef}
      onToggle={() => setOpenTrack(openTrack === a.id ? null : a.id)}
      siblings={siblings ?? []}
      onMoveRoot={siblings ? null : (to) => moveRoot(index, to)}
      onGrip={(e) => start(e, a.id)}
      onMoveTo={(folderId) => {
        void controller.moveToFolder(a.id, folderId);
        if (folderId) setFolderOpen(folderId, true);
      }}
      onRemove={() => void remove(a)}
    />
  );

  return (
    <Card aria-label="Biblioteca de músicas" className="media-channel" title="Biblioteca">
      <SearchField value={query} onChange={setQuery} label="Buscar música" />
      {tracks.length === 0 && media.folders.length === 0 ? (
        <p className="hint">Nenhuma música ainda. Envie abaixo.</p>
      ) : (
        <div className="lib-list lib-tree">
          <div className={cx('lib-row lib-root', isDrop(ROOT) && 'is-drop')} data-drop={ROOT}>
            <Icon name="home" size={18} className="lib-root-icon" label="Raiz" />
            <span className="lib-name">Raiz</span>
            <span className="media-len lib-count" aria-label={`${tracks.length} músicas`}>
              {tracks.length}
            </span>
            <button
              type="button"
              className="media-ib"
              aria-label="Nova pasta"
              title="Nova pasta"
              disabled={searching}
              onClick={() => void newFolder()}
            >
              <Icon name="folder-plus" size={18} />
            </button>
          </div>
          {shown.length === 0 && <p className="hint lib-none">Nada encontrado.</p>}
          {shown.map((item) => {
            const index = tree.findIndex((t) => rootKey(t) === rootKey(item));
            if (item.kind === 'track') return trackRow(item.asset, index, tree.length, null, null);
            const f = item.folder;
            const isOpen = searching || openFolders.has(f.id);
            return (
              <Fragment key={f.id}>
                <FolderRow
                  folder={f}
                  count={item.tracks.length}
                  index={index}
                  rootCount={tree.length}
                  open={isOpen}
                  searching={searching}
                  renaming={renaming === f.id}
                  drop={isDrop(f.id)}
                  sounding={item.tracks.some((t) => t.id === playingId)}
                  flipRef={flipRef}
                  onToggle={() => setFolderOpen(f.id, !openFolders.has(f.id))}
                  onMove={(to) => moveRoot(index, to)}
                  onRename={() => setRenaming(f.id)}
                  onRenamed={(name) => {
                    setRenaming(null);
                    if (name && name !== f.name) void controller.renameFolder(f.id, name);
                  }}
                  onDelete={() => void deleteFolder(f)}
                />
                {isOpen &&
                  item.tracks.map((t, i) => trackRow(t, i, item.tracks.length, f, item.tracks))}
                {isOpen && item.tracks.length === 0 && (
                  <p className="hint lib-nested lib-folder-empty" data-drop={f.id}>
                    Pasta vazia: arraste músicas para cá.
                  </p>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function FolderRow({
  folder,
  count,
  index,
  rootCount,
  open,
  searching,
  renaming,
  drop,
  sounding,
  flipRef,
  onToggle,
  onMove,
  onRename,
  onRenamed,
  onDelete,
}: {
  folder: MediaFolder;
  count: number;
  index: number;
  rootCount: number;
  open: boolean;
  searching: boolean;
  renaming: boolean;
  drop: boolean;
  sounding: boolean;
  flipRef: (id: string) => (el: HTMLElement | null) => void;
  onToggle: () => void;
  onMove: (to: number) => void;
  onRename: () => void;
  onRenamed: (name: string) => void;
  onDelete: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (renaming) input.current?.select();
  }, [renaming]);
  return (
    <div
      ref={flipRef(`f:${folder.id}`)}
      className={cx('lib-row lib-folder', drop && 'is-drop')}
      data-drop={folder.id}
    >
      <MoveButtons
        title={folder.name}
        index={index}
        count={rootCount}
        disabled={searching}
        onMove={onMove}
      />
      {renaming ? (
        <span className="lib-title">
          <Icon name="folder-open" size={18} className="lib-folder-icon" />
          <input
            ref={input}
            className="lib-rename"
            defaultValue={folder.name}
            maxLength={60}
            aria-label={`Nome da pasta ${folder.name}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                e.currentTarget.value = folder.name;
                e.currentTarget.blur();
              }
            }}
            onBlur={(e) => onRenamed(e.currentTarget.value.trim())}
          />
        </span>
      ) : (
        <button
          type="button"
          className="lib-title"
          aria-expanded={open}
          aria-label={`Pasta ${folder.name}`}
          onClick={() => !searching && onToggle()}
        >
          <Icon name="chevron-right" size={16} className="lib-chev" />
          <Icon name={open ? 'folder-open' : 'folder'} size={18} className="lib-folder-icon" />
          <span className="lib-name">{folder.name}</span>
        </button>
      )}
      {sounding && <Equalizer />}
      <span className="media-len lib-count" aria-label={`${count} músicas`}>
        {count}
      </span>
      <button
        type="button"
        className="media-ib"
        aria-label={`Renomear a pasta ${folder.name}`}
        title="Renomear"
        onClick={onRename}
      >
        <Icon name="edit" size={16} />
      </button>
      <Button
        variant="ghost"
        size="sm"
        icon="trash"
        aria-label={`Apagar a pasta ${folder.name}`}
        title="Apagar a pasta (as músicas voltam para a raiz)"
        onClick={onDelete}
      />
    </div>
  );
}

function TrackRow({
  asset: a,
  folder,
  folders,
  index,
  count,
  searching,
  open,
  playing,
  preparing,
  dragging,
  flipRef,
  onToggle,
  siblings,
  onMoveRoot,
  onGrip,
  onMoveTo,
  onRemove,
}: {
  asset: MediaAsset;
  folder: MediaFolder | null;
  folders: MediaFolder[];
  index: number;
  count: number;
  searching: boolean;
  open: boolean;
  playing: boolean;
  preparing: boolean;
  dragging: boolean;
  flipRef: (id: string) => (el: HTMLElement | null) => void;
  onToggle: () => void;
  /** The folder's tracks (its arrows move the track among them); empty in the root. */
  siblings: MediaAsset[];
  /** In the root: moves it among the root's folders and tracks. */
  onMoveRoot: ((to: number) => void) | null;
  onGrip: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onMoveTo: (folderId: string | null) => void;
  onRemove: () => void;
}) {
  const controller = useMediaController()!;
  const moveInFolder = useMoveAsset(siblings);
  const blocked = !isPlayable(a);
  const onMove = (to: number) => (onMoveRoot ? onMoveRoot(to) : moveInFolder(a.id, to));
  return (
    <>
      <div
        ref={flipRef(`t:${a.id}`)}
        className={cx(
          'lib-row',
          folder && 'lib-nested',
          playing && 'is-on',
          open && 'is-open',
          dragging && 'is-dragging',
        )}
        data-drop={folder ? folder.id : ROOT}
      >
        <MoveButtons
          title={a.title}
          index={index}
          count={count}
          disabled={searching}
          onMove={onMove}
        />
        <button
          type="button"
          className="media-ib grip"
          aria-label={`Arrastar ${a.title} para uma pasta`}
          title="Arraste para uma pasta (ou para a raiz)"
          disabled={searching}
          onPointerDown={onGrip}
        >
          <Icon name="grip" size={18} />
        </button>
        <button type="button" className="lib-title" aria-expanded={open} onClick={onToggle}>
          <Icon name="chevron-right" size={16} className="lib-chev" />
          <span className="lib-name">{a.title}</span>
        </button>
        {blocked ? (
          <span className="small lib-meta media-warn" title={BLOCKED_TEXT}>
            <Icon name="alert" size={14} /> pontos fora
          </span>
        ) : (
          a.points.length > 0 && (
            <span className="small lib-meta" title={`${a.points.length} pontos de reprodução`}>
              <Icon name="flag" size={14} /> {a.points.length}
            </span>
          )
        )}
        <span className="media-len">{fmtTime(a.duration_ms)}</span>
        {folders.length > 0 && (
          <label className="media-ib lib-move" title="Mover para…">
            <Icon name="folder-move" size={18} />
            <select
              aria-label={`Mover ${a.title} para…`}
              value={a.folder_id ?? ''}
              onChange={(e) => onMoveTo(e.target.value || null)}
            >
              <option value="">Raiz</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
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
          disabled={playing || blocked}
          onClick={() => void controller.prepareMusic(a.id)}
        >
          {playing ? (preparing ? 'Carregando' : 'Tocando') : 'Tocar'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon="trash"
          aria-label={`Apagar ${a.title}`}
          onClick={onRemove}
        />
      </div>
      {open && (
        <div ref={flipRef(`p:${a.id}`)} className={cx('lib-points', folder && 'lib-nested')}>
          <PointsPanel asset={a} />
        </div>
      )}
    </>
  );
}

/** The editor's page for this track, as a link styled like a small button. */
function EditPointsLink({ asset, label }: { asset: MediaAsset; label: string }) {
  return (
    <Link to={pointsPath(asset.id)} className="vg-btn vg-btn-secondary vg-btn-sm">
      <Icon name="flag" size={16} />
      <span className="vg-btn-label">{label}</span>
    </Link>
  );
}

/** Under an open library row: the track's points and areas, to play or queue. */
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
