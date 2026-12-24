import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { BottomSheet, Icon, type SidebarItem, type SidebarLink } from '../ui';
import { cx } from '../ui/cx';
import './mobile-nav.css';

/**
 * Phones: four buttons at the bottom of the screen and a "Mais" sheet with everything else.
 * Built from the same items as the bookmarks, so both always agree. Hidden (by CSS) from
 * tablet width up, where the bookmarks take over.
 */
export function MobileNav({
  items,
  footer,
  bar,
  short = {},
  head,
}: {
  items: readonly SidebarItem[];
  footer: readonly SidebarLink[];
  /** Ids of the three items that get their own button (in this order). */
  bar: readonly string[];
  /** Shorter labels for the bar ("Minha ficha" → "Ficha"). */
  short?: Readonly<Record<string, string>>;
  /** Shown at the top of the "Mais" sheet (the in-game day). */
  head?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // A new page closes the sheet (derived during render: no effect, no extra paint).
  const { pathname } = useLocation();
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (open) setOpen(false);
  }

  const links = items.filter((it): it is SidebarLink => 'id' in it);
  const barLinks = bar
    .map((id) => links.find((l) => l.id === id))
    .filter((l): l is SidebarLink => l !== undefined);
  // An open drawer (an item without a route, like Dados) outranks the page below it.
  const drawerOpen = barLinks.some((l) => !l.to && l.active);
  const restActive =
    !drawerOpen && [...links, ...footer].some((l) => l.active && !bar.includes(l.id));

  // The rest, keeping the bookmarks' sections (GM); the footer goes last, after a rule.
  const groups: { title?: string; links: SidebarLink[] }[] = [{ links: [] }];
  for (const it of items) {
    if ('section' in it) groups.push({ title: it.section, links: [] });
    else if (!bar.includes(it.id)) groups[groups.length - 1]!.links.push(it);
  }
  const sheetGroups = groups.filter((g) => g.links.length > 0);
  // With sections (GM), every group is a grid of tiles; without (players), one plain list.
  const tiles = sheetGroups.some((g) => g.title);

  const close = () => setOpen(false);
  const entry = (l: SidebarLink, onPick?: () => void) => {
    const content = (
      <>
        <Icon name={l.icon} size={20} />
        <span className="mnav-sheet-label">{l.label}</span>
        {l.badge != null && <span className="mnav-sheet-badge">{l.badge}</span>}
      </>
    );
    const props = {
      className: cx('mnav-sheet-item', l.active && 'is-active'),
      'aria-current': l.active ? ('page' as const) : undefined,
    };
    return l.to ? (
      <Link key={l.id} to={l.to} {...props} onClick={onPick}>
        {content}
      </Link>
    ) : (
      <button
        key={l.id}
        type="button"
        {...props}
        onClick={() => {
          onPick?.();
          l.onClick?.();
        }}
      >
        {content}
      </button>
    );
  };

  const barButton = (l: SidebarLink) => {
    const content = (
      <>
        <Icon name={l.icon} size={22} />
        <span>{short[l.id] ?? l.label}</span>
        {l.badge != null && (
          <span className="mnav-badge" aria-hidden="true">
            {l.badge}
          </span>
        )}
      </>
    );
    const props = {
      className: cx('mnav-item', l.active && !open && (!drawerOpen || !l.to) && 'is-active'),
      'aria-current': l.active ? ('page' as const) : undefined,
    };
    return l.to ? (
      <Link key={l.id} to={l.to} {...props}>
        {content}
      </Link>
    ) : (
      <button
        key={l.id}
        type="button"
        {...props}
        onClick={() => {
          close();
          l.onClick?.();
        }}
      >
        {content}
      </button>
    );
  };

  return (
    <>
      <nav className="mnav" aria-label="Principal">
        {barLinks.map(barButton)}
        <button
          type="button"
          className={cx('mnav-item', (open || restActive) && 'is-active')}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="lists" size={22} />
          <span>Mais</span>
        </button>
      </nav>
      <BottomSheet open={open} onClose={close} label="Mais" aboveBar>
        {head && <div className="mnav-sheet-head">{head}</div>}
        {sheetGroups.map((g, i) => (
          <div key={g.title ?? `g${i}`} className="mnav-sheet-group">
            {g.title && <p className="mnav-sheet-title">{g.title}</p>}
            <div className={cx('mnav-sheet-list', tiles && 'is-grid')}>
              {g.links.map((l) => entry(l, close))}
            </div>
          </div>
        ))}
        <hr className="mnav-sheet-rule" />
        <div className="mnav-sheet-list">{footer.map((l) => entry(l, close))}</div>
      </BottomSheet>
    </>
  );
}
