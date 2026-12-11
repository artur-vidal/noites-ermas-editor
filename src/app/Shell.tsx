import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useAuth } from './auth/context';
import { useDice } from '../features/dice/diceContext';
import { CombatBanner } from '../features/combat/CombatBanner';
import { CalendarBadge } from '../features/calendar/CalendarBadge';
import { Sidebar, Skeleton, type IconName, type SidebarItem, type SidebarLink } from '../ui';
import { OfflineBanner } from './OfflineBanner';
import './shell.css';

const COLLAPSED_KEY = 'vg-sidebar-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Which "page" a path is, for the entrance animation: /ficha/:id/:tab is one page per sheet. */
function pageKey(pathname: string): string {
  const m = /^\/ficha\/[^/]+/.exec(pathname);
  return m ? m[0] : pathname;
}

/** True when `path` is the current page (or, for sections, one of its sub-pages). */
function isActive(pathname: string, path: string, exact = false): boolean {
  if (exact) return pathname === path;
  return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * The notebook: bookmark ribbons on the left (the same on every page), the open page on the
 * right, and the session pieces (combat banner, offline strip) on top of it.
 */
export function Shell() {
  const { profile, signOut } = useAuth();
  const isGm = profile?.role === 'gm';
  const { pathname } = useLocation();
  const dice = useDice();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  // Fixed pieces (the media dock) sit beside the bookmarks, whatever their width.
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--side-w', `var(--bookmarks-w${collapsed ? '-collapsed' : ''})`);
    return () => {
      root.removeProperty('--side-w');
    };
  }, [collapsed]);

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1');
      } catch {
        // Storage blocked: the choice lasts for this visit only.
      }
      return !c;
    });
  };

  const link = (id: string, icon: IconName, label: string, to: string, exact = false) => ({
    id,
    icon,
    label,
    to,
    active: isActive(pathname, to, exact),
  });
  // The open sheet keeps "Minha ficha" lit for players; for the GM a sheet belongs to Grupo.
  const onSheet = pathname.startsWith('/ficha');
  const diceItem: SidebarLink = {
    id: 'dados',
    icon: 'dice',
    label: 'Dados',
    active: dice.open,
    badge: !dice.open && dice.unseen > 0 ? dice.unseen : undefined,
    onClick: () => dice.setOpen(!dice.open),
  };

  const items: SidebarItem[] = isGm
    ? [
        { ...link('grupo', 'home', 'Grupo', '/', true), active: pathname === '/' || onSheet },
        link('calendario', 'calendar', 'Calendário', '/calendario'),
        link('npcs', 'npcs', 'NPCs', '/npcs'),
        link('compendio', 'compendium', 'Compêndio', '/compendio'),
        diceItem,
        { section: 'Sessão' },
        link('combate', 'combat', 'Combate', '/mestre/combate'),
        link('midia', 'media', 'Mídia', '/mestre/midia'),
        link('handouts', 'handouts', 'Handouts', '/mestre/handouts'),
        link('acoes', 'actions', 'Ações', '/mestre/acoes'),
        { section: 'Mundo' },
        link('confidentes', 'confidants', 'Confidentes', '/mestre/confidentes'),
        link('listas', 'lists', 'Listas', '/mestre/listas'),
        { section: 'Administração' },
        link('jogadores', 'players', 'Jogadores', '/mestre/jogadores'),
        link('backup', 'backup', 'Backup', '/mestre/backup'),
      ]
    : [
        link('inicio', 'home', 'Início', '/', true),
        { ...link('ficha', 'sheet', 'Minha ficha', '/ficha'), active: onSheet },
        link('calendario', 'calendar', 'Calendário', '/calendario'),
        link('npcs', 'npcs', 'NPCs', '/npcs'),
        link('compendio', 'compendium', 'Compêndio', '/compendio'),
        diceItem,
      ];

  const footer: SidebarLink[] = [
    link('conta', 'account', 'Minha conta', '/conta'),
    { id: 'sair', icon: 'logout', label: 'Sair', onClick: () => void signOut() },
  ];

  return (
    <div className="shell">
      <div className="shell-side">
        <Sidebar
          items={items}
          footer={footer}
          collapsed={collapsed}
          onToggle={toggle}
          subtitle={isGm ? 'mestre' : 'noites ermas'}
          status={<CalendarBadge compact={collapsed} />}
        />
      </div>
      <div className="shell-page">
        <OfflineBanner />
        <CombatBanner />
        <main className="shell-main">
          {/* Each page fades and rises in; the sheet's tabs don't count as a new page. */}
          <div key={pageKey(pathname)} className="shell-route">
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}

/** While a page's code loads: a sheet-shaped placeholder, not a jump. */
export function PageSkeleton() {
  return (
    <div className="page-skeleton" aria-busy="true" aria-label="Carregando">
      <Skeleton width="40%" height={40} />
      <Skeleton width="100%" height={180} />
      <Skeleton width="85%" />
      <Skeleton width="60%" />
    </div>
  );
}
