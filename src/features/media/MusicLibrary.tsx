import {
  Fragment,
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { Link } from 'react-router';
import { Button, Card, Icon, useConfirm } from '../../ui';
import { cx } from '../../ui/cx';
import { useFlip } from '../../ui/motion';
import type { MediaAsset, MediaFolder } from './controller';
import {
  musicTree,
  normalizeSearch,
  placeItem,
  ROOT,
  rootAfterDeleting,
  rootKey,
  searchTree,
  type DragItem,
  type DropAt,
  type RootItem,
} from './library';
import { useMedia, useMediaController } from './mediaContext';
import { areaItem, areasOf, fmtTime, isPlayable, trackBounds } from './mediaFormat';
import { pointsPath } from './mediaRoutes';
import { SearchField } from './mediaUi';
import { useLibrary, useRemoveAsset } from './useMediaLibrary';
import { Equalizer, PointsMap } from './Waveform';

/** Why a track can't play: the Início or the Fim went past some of its points. */
export const BLOCKED_TEXT =
  'Não toca: há pontos fora do trecho entre Início e Fim. Apague-os ou mova o Início/Fim no editor de pontos.';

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

/** Where a drag would land: a position (shown as a line), or inside a folder (highlighted). */
type Target = { at: DropAt; into: string | null };

/**
 * The drop target under the pointer. Rows say what they are (`data-dnd`) and where they sit:
 * root rows their `data-root-index`, folder tracks their folder (`data-container`) and
 * `data-index`. On a track row, the upper half drops before it and the lower half after it; on
 * a folder row, its middle drops a track inside (at the end), its edges before or after it.
 */
function targetAt(x: number, y: number, dragged: DragItem, tree: RootItem[]): Target | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-dnd]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const f = (y - r.top) / Math.max(1, r.height);
  const rootIndex = Number(el.dataset.rootIndex);
  /** Tracks in a folder (and its empty space) know their folder's place in the root. */
  const folderIndex = Number(el.dataset.folderIndex);
  const root = (index: number): Target => ({ at: { container: ROOT, index }, into: null });
  switch (el.dataset.dnd) {
    case 'root':
      return root(0);
    case 'folder': {
      const id = el.dataset.id!;
      if (dragged.kind === 'folder') return root(f < 0.5 ? rootIndex : rootIndex + 1);
      if (f < 0.25) return root(rootIndex);
      if (f > 0.75) {
        return el.dataset.open === 'true'
          ? { at: { container: id, index: 0 }, into: null }
          : root(rootIndex + 1);
      }
      const item = tree[rootIndex];
      const count = item?.kind === 'folder' ? item.tracks.length : 0;
      return { at: { container: id, index: count }, into: id };
    }
    case 'empty':
      return dragged.kind === 'folder'
        ? root(folderIndex + 1)
        : { at: { container: el.dataset.id!, index: 0 }, into: el.dataset.id! };
    case 'track': {
      const container = el.dataset.container!;
      if (container === ROOT) return root(f < 0.5 ? rootIndex : rootIndex + 1);
      // A folder can't go inside another: over a folder's tracks it goes after that folder.
      if (dragged.kind === 'folder') return root(folderIndex + 1);
      const index = Number(el.dataset.index);
      return { at: { container, index: f < 0.5 ? index : index + 1 }, into: null };
    }
    default:
      return null;
  }
}

/** Where the insertion line goes for a position: the top of the row there, or the end. */
function lineFor(list: HTMLElement, at: DropAt): { y: number; nested: boolean } | null {
  const nested = at.container !== ROOT;
  const rows = nested
    ? [
        ...list.querySelectorAll<HTMLElement>(
          `[data-dnd="track"][data-container="${at.container}"]`,
        ),
      ]
    : [...list.querySelectorAll<HTMLElement>(':scope > [data-root-index]')];
  const visible = rows.filter((r) => !r.hidden);
  const top = list.getBoundingClientRect().top;
  const bottomOf = (el: Element) => el.getBoundingClientRect().bottom - top;
  const row = visible[at.index];
  if (row) return { y: row.getBoundingClientRect().top - top, nested };
  if (!nested) {
    // The end of the root: below everything (an open folder or a track's points included).
    const items = [...list.children].filter(
      (el) => !el.classList.contains('lib-drop-line') && !(el as HTMLElement).hidden,
    );
    const last = items[items.length - 1];
    return last ? { y: bottomOf(last), nested } : null;
  }
  const last = visible[visible.length - 1];
  if (!last) {
    const empty = list.querySelector(`[data-dnd="empty"][data-id="${at.container}"]`);
    return empty ? { y: empty.getBoundingClientRect().top - top, nested } : null;
  }
  const after = last.nextElementSibling;
  return { y: bottomOf(after?.classList.contains('lib-points') ? after : last), nested };
}

/**
 * Dragging by the grip: a track goes anywhere (between rows of the root or of an open folder,
 * or into a folder); a folder moves in the root. The row follows the pointer by transform, a
 * line shows where it would land, and near the window's edges the page scrolls.
 */
function useTreeDrag(
  listRef: RefObject<HTMLDivElement | null>,
  lineRef: RefObject<HTMLDivElement | null>,
  treeRef: RefObject<RootItem[]>,
  onDrop: (item: DragItem, at: DropAt) => void,
) {
  const [drag, setDrag] = useState<{ item: DragItem; into: string | null } | null>(null);
  const start = (e: ReactPointerEvent<HTMLButtonElement>, item: DragItem) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const row = e.currentTarget.closest<HTMLElement>('.lib-row');
    const y0 = e.clientY;
    const scroll0 = window.scrollY;
    let x = e.clientX;
    let y = e.clientY;
    let moved = false;
    let target: Target | null = null;
    let frame = 0;
    const showLine = () => {
      const line = lineRef.current;
      const list = listRef.current;
      if (!line || !list) return;
      const at = target && !target.into ? lineFor(list, target.at) : null;
      line.classList.toggle('is-on', at !== null);
      line.classList.toggle('is-nested', at?.nested ?? false);
      if (at) line.style.transform = `translateY(${at.y}px)`;
    };
    const update = () => {
      if (row) row.style.transform = `translateY(${y - y0 + window.scrollY - scroll0}px)`;
      const next = targetAt(x, y, item, treeRef.current ?? []) ?? target;
      const changed =
        next?.into !== target?.into ||
        next?.at.container !== target?.at.container ||
        next?.at.index !== target?.at.index;
      target = next;
      if (changed) setDrag({ item, into: target?.into ?? null });
      showLine();
    };
    /** Near the top or bottom of the window the page scrolls, so far places can be reached. */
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
        setDrag({ item, into: null });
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
      lineRef.current?.classList.remove('is-on');
      setDrag(null);
      if (moved && target) onDrop(item, target.at);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  return { drag, start };
}

/** What the rows ask the library to do. Stable across renders, so rows can skip theirs. */
interface RowActions {
  toggleTrack: (id: string) => void;
  toggleFolder: (id: string) => void;
  grip: (e: ReactPointerEvent<HTMLButtonElement>, item: DragItem) => void;
  gripKey: (e: KeyboardEvent<HTMLButtonElement>, item: DragItem, at: DropAt, count: number) => void;
  moveTo: (assetId: string, folderId: string | null) => void;
  remove: (a: MediaAsset) => void;
  rename: (folderId: string) => void;
  renamed: (folder: MediaFolder, name: string) => void;
  deleteFolder: (folder: MediaFolder) => void;
}

/** Wrappers that always call the latest handlers (set after each render). */
function useStableActions(handlers: RowActions): RowActions {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  return useMemo<RowActions>(
    () => ({
      toggleTrack: (...a) => latest.current.toggleTrack(...a),
      toggleFolder: (...a) => latest.current.toggleFolder(...a),
      grip: (...a) => latest.current.grip(...a),
      gripKey: (...a) => latest.current.gripKey(...a),
      moveTo: (...a) => latest.current.moveTo(...a),
      remove: (...a) => latest.current.remove(...a),
      rename: (...a) => latest.current.rename(...a),
      renamed: (...a) => latest.current.renamed(...a),
      deleteFolder: (...a) => latest.current.deleteFolder(...a),
    }),
    [],
  );
}

/**
 * The music library: a root with folders and loose tracks, folders with their tracks. Every
 * row has a grip: drag it to reorder, to put a track in a folder or take it out (↑ / ↓ on the
 * grip move by one). The "mover para" menu moves a track between folders too. A search
 * filters it all.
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
  // The list filters a moment later than the box (in the background): typing stays smooth.
  const deferredQuery = useDeferredValue(query);
  const searching = normalizeSearch(deferredQuery) !== '';
  const tree = musicTree(tracks, media.folders);
  // Every row stays mounted: a search, or closing a folder, only hides rows (cheap even with a
  // big library, where re-creating rows on each key would stutter).
  const shown = searchTree(tree, deferredQuery);
  const shownTracks = new Set(
    shown.flatMap((i) => (i.kind === 'track' ? [i.asset.id] : i.tracks.map((t) => t.id))),
  );
  const shownFolders = new Set(shown.flatMap((i) => (i.kind === 'folder' ? [i.folder.id] : [])));
  const row = media.musicHeard ?? media.rows.music;
  const playingId = row && row.status !== 'idle' ? row.asset_id : null;

  const listRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  // The drag reads the latest arrangement (kept after each render).
  const treeRef = useRef(tree);
  useEffect(() => {
    treeRef.current = tree;
  });
  const drop = (item: DragItem, at: DropAt) => {
    const p = placeItem(treeRef.current, item, at);
    if (!p) return;
    void controller.place(p);
    if (p.kind === 'folder') setFolderOpen(p.folderId, true);
  };
  const { drag, start } = useTreeDrag(listRef, lineRef, treeRef, drop);
  const draggingKey = drag ? `${drag.item.kind === 'folder' ? 'f' : 't'}:${drag.item.id}` : null;
  // Rows glide when the arrangement changes (not when a search hides some).
  const flipRef = useFlip(
    searching
      ? `search:${deferredQuery}`
      : `${tree.map((i) => (i.kind === 'folder' ? `${rootKey(i)}[${openFolders.has(i.folder.id)}:${i.tracks.map((t) => t.id).join(',')}]` : rootKey(i))).join('|')}#${openTrack}`,
    { skip: draggingKey },
  );

  /** ↑ / ↓ on a grip: one position up or down in its container. */
  const nudge = (
    e: KeyboardEvent<HTMLButtonElement>,
    item: DragItem,
    at: DropAt,
    count: number,
  ) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const up = e.key === 'ArrowUp';
    if (up ? at.index === 0 : at.index >= count - 1) return;
    drop(item, { container: at.container, index: up ? at.index - 1 : at.index + 2 });
  };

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

  const actions = useStableActions({
    toggleTrack: (id) => setOpenTrack(openTrack === id ? null : id),
    toggleFolder: (id) => setFolderOpen(id, !openFolders.has(id)),
    grip: (e, item) => start(e, item),
    gripKey: (e, item, at, count) => nudge(e, item, at, count),
    moveTo: (assetId, folderId) => {
      void controller.moveToFolder(assetId, folderId);
      if (folderId) setFolderOpen(folderId, true);
    },
    remove: (a) => void remove(a),
    rename: (id) => setRenaming(id),
    renamed: (f, name) => {
      setRenaming(null);
      if (name && name !== f.name) void controller.renameFolder(f.id, name);
    },
    deleteFolder: (f) => void deleteFolder(f),
  });
  // The "mover para" menu's options, the same array while the folders don't change.
  const optionsKey = JSON.stringify(media.folders.map((f) => [f.id, f.name]));
  const folderOptions = useMemo(() => JSON.parse(optionsKey) as [string, string][], [optionsKey]);

  /** A track of the root (`folder` null) or of a folder, at `index` among `count`. */
  const trackRow = (
    a: MediaAsset,
    rootIndex: number,
    index: number,
    count: number,
    folder: MediaFolder | null,
    hidden: boolean,
  ) => (
    <TrackRow
      key={a.id}
      hidden={hidden}
      asset={a}
      folder={folder}
      folderOptions={folderOptions}
      rootIndex={rootIndex}
      index={index}
      count={count}
      searching={searching}
      open={openTrack === a.id}
      playing={playingId === a.id}
      preparing={playingId === a.id && row?.status === 'preparing'}
      dragging={draggingKey === `t:${a.id}`}
      flipRef={flipRef}
      actions={actions}
    />
  );

  return (
    <Card aria-label="Biblioteca de músicas" className="media-channel" title="Biblioteca">
      <SearchField value={query} onChange={setQuery} label="Buscar música" />
      {tracks.length === 0 && media.folders.length === 0 ? (
        <p className="hint">Nenhuma música ainda. Envie abaixo.</p>
      ) : (
        <div ref={listRef} className="lib-list lib-tree">
          <div className="lib-row lib-root" data-dnd="root">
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
          {tree.map((item, rootIndex) => {
            if (item.kind === 'track') {
              const hidden = !shownTracks.has(item.asset.id);
              return trackRow(item.asset, rootIndex, rootIndex, tree.length, null, hidden);
            }
            const f = item.folder;
            const folderHidden = !shownFolders.has(f.id);
            const isOpen = searching || openFolders.has(f.id);
            return (
              <Fragment key={f.id}>
                <FolderRow
                  hidden={folderHidden}
                  folder={f}
                  count={item.tracks.length}
                  rootIndex={rootIndex}
                  rootCount={tree.length}
                  open={isOpen}
                  searching={searching}
                  renaming={renaming === f.id}
                  drop={drag?.into === f.id}
                  dragging={draggingKey === `f:${f.id}`}
                  sounding={item.tracks.some((t) => t.id === playingId)}
                  flipRef={flipRef}
                  actions={actions}
                />
                {item.tracks.map((t, i) =>
                  trackRow(
                    t,
                    rootIndex,
                    i,
                    item.tracks.length,
                    f,
                    folderHidden || !isOpen || !shownTracks.has(t.id),
                  ),
                )}
                {item.tracks.length === 0 && (
                  <p
                    hidden={folderHidden || !isOpen}
                    className={cx(
                      'hint lib-nested lib-folder-empty',
                      drag?.into === f.id && 'is-drop',
                    )}
                    data-dnd="empty"
                    data-id={f.id}
                    data-folder-index={rootIndex}
                  >
                    Pasta vazia: arraste músicas para cá.
                  </p>
                )}
              </Fragment>
            );
          })}
          <div ref={lineRef} className="lib-drop-line" aria-hidden="true" />
        </div>
      )}
    </Card>
  );
}

const FolderRow = memo(function FolderRow({
  hidden,
  folder,
  count,
  rootIndex,
  rootCount,
  open,
  searching,
  renaming,
  drop,
  dragging,
  sounding,
  flipRef,
  actions,
}: {
  hidden: boolean;
  folder: MediaFolder;
  count: number;
  rootIndex: number;
  rootCount: number;
  open: boolean;
  searching: boolean;
  renaming: boolean;
  drop: boolean;
  dragging: boolean;
  sounding: boolean;
  flipRef: (id: string) => (el: HTMLElement | null) => void;
  actions: RowActions;
}) {
  const item: DragItem = { kind: 'folder', id: folder.id };
  const onRenamed = (name: string) => actions.renamed(folder, name);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (renaming) input.current?.select();
  }, [renaming]);
  return (
    <div
      ref={flipRef(`f:${folder.id}`)}
      hidden={hidden}
      className={cx('lib-row lib-folder', drop && 'is-drop', dragging && 'is-dragging')}
      data-dnd="folder"
      data-id={folder.id}
      data-root-index={rootIndex}
      data-open={open}
    >
      <button
        type="button"
        className="media-ib grip"
        aria-label={`Mover a pasta ${folder.name} (arraste, ou ↑ ↓)`}
        title="Arraste para mudar a ordem"
        disabled={searching}
        onPointerDown={(e) => actions.grip(e, item)}
        onKeyDown={(e) =>
          actions.gripKey(e, item, { container: ROOT, index: rootIndex }, rootCount)
        }
      >
        <Icon name="grip" size={18} />
      </button>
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
          onClick={() => !searching && actions.toggleFolder(folder.id)}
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
        onClick={() => actions.rename(folder.id)}
      >
        <Icon name="edit" size={16} />
      </button>
      <Button
        variant="ghost"
        size="sm"
        icon="trash"
        aria-label={`Apagar a pasta ${folder.name}`}
        title="Apagar a pasta (as músicas voltam para a raiz)"
        onClick={() => actions.deleteFolder(folder)}
      />
    </div>
  );
});

const TrackRow = memo(function TrackRow({
  hidden,
  asset: a,
  folder,
  folderOptions,
  rootIndex,
  index,
  count,
  searching,
  open,
  playing,
  preparing,
  dragging,
  flipRef,
  actions,
}: {
  /** Hidden by a search, or in a closed folder (it stays mounted). */
  hidden: boolean;
  asset: MediaAsset;
  folder: MediaFolder | null;
  /** The "mover para" menu's folders: [id, name]. */
  folderOptions: [string, string][];
  /** In the root: its position there; in a folder: the folder's. */
  rootIndex: number;
  /** Its position in its container (the root or its folder), among `count`. */
  index: number;
  count: number;
  searching: boolean;
  open: boolean;
  playing: boolean;
  preparing: boolean;
  dragging: boolean;
  flipRef: (id: string) => (el: HTMLElement | null) => void;
  actions: RowActions;
}) {
  const controller = useMediaController()!;
  const item: DragItem = { kind: 'track', id: a.id };
  const at: DropAt = { container: folder?.id ?? ROOT, index };
  const blocked = !isPlayable(a);
  return (
    <>
      <div
        ref={flipRef(`t:${a.id}`)}
        hidden={hidden}
        className={cx(
          'lib-row',
          folder && 'lib-nested',
          playing && 'is-on',
          open && 'is-open',
          dragging && 'is-dragging',
        )}
        data-dnd="track"
        data-container={folder?.id ?? ROOT}
        data-index={index}
        {...(folder ? { 'data-folder-index': rootIndex } : { 'data-root-index': rootIndex })}
      >
        <button
          type="button"
          className="media-ib grip"
          aria-label={`Mover ${a.title} (arraste, ou ↑ ↓)`}
          title="Arraste para mudar a ordem ou levar a uma pasta"
          disabled={searching}
          onPointerDown={(e) => actions.grip(e, item)}
          onKeyDown={(e) => actions.gripKey(e, item, at, count)}
        >
          <Icon name="grip" size={18} />
        </button>
        <button
          type="button"
          className="lib-title"
          aria-expanded={open}
          onClick={() => actions.toggleTrack(a.id)}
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
            <span className="small lib-meta" title={`${a.points.length} pontos de reprodução`}>
              <Icon name="flag" size={14} /> {a.points.length}
            </span>
          )
        )}
        <span className="media-len">{fmtTime(a.duration_ms)}</span>
        {folderOptions.length > 0 && (
          <label className="media-ib lib-move" title="Mover para…">
            <Icon name="folder-move" size={18} />
            <select
              aria-label={`Mover ${a.title} para…`}
              value={a.folder_id ?? ''}
              onChange={(e) => actions.moveTo(a.id, e.target.value || null)}
            >
              <option value="">Raiz</option>
              {folderOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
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
          onClick={() => actions.remove(a)}
        />
      </div>
      {open && !hidden && (
        <div ref={flipRef(`p:${a.id}`)} className={cx('lib-points', folder && 'lib-nested')}>
          <PointsPanel asset={a} />
        </div>
      )}
    </>
  );
});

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
