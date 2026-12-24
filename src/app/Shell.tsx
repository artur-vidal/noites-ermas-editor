import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useAuth } from './auth/context';
import { useDiceActions, useDiceBadge } from '../features/dice/diceContext';
import { CombatBanner } from '../features/combat/CombatBanner';
import { CalendarBadge } from '../features/calendar/CalendarBadge';
import {
  Loading,
  Sidebar,
  Skeleton,
  SkeletonHead,
  SkeletonSheet,
  type IconName,
  type SidebarItem,
  type SidebarLink,
} from '../ui';
import { NARROW, PHONE, useMediaQuery } from '../ui/useMediaQuery';
import { MobileNav } from './MobileNav';
import { OfflineBanner } from './OfflineBanner';
import { ScreenErrorBoundary } from './ScreenErrorBoundary';
import './shell.css';

const COLLAPSED_KEY = 'vg-sidebar-collapsed';

/** This browser's last choice, or null when it never toggled (then the account decides). */
function readCollapsed(): boolean | null {
  try {
    const v = localStorage.getItem(COLLAPSED_KEY);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

/** Which "page" a path is, for the entrance animation: /ficha/:id/:tab is one page per sheet. */
function pageKey(pathname: string): string {
  const m = /^\/(?:ficha|mestre\/fichas-npc)\/[^/]+/.exec(pathname);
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
  const { profile, signOut, preferences } = useAuth();
  const isGm = profile?.role === 'gm';
  const { pathname } = useLocation();
  const dice = useDiceBadge();
  const { setOpen: setDiceOpen } = useDiceActions();
  const [local, setLocal] = useState(readCollapsed);
  const phone = useMediaQuery(PHONE);
  const narrow = useMediaQuery(NARROW);
  // Order: this browser's last toggle → tablets start collapsed → the account's "start
  // collapsed" → open.
  const collapsed = local ?? (narrow || (preferences?.sidebarCollapsed ?? false));
  // Fixed pieces (the media dock) sit beside the bookmarks, whatever their width; phones have
  // no bookmarks (the bottom bar instead).
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty(
      '--side-w',
      phone ? '0px' : `var(--bookmarks-w${collapsed ? '-collapsed' : ''})`,
    );
    return () => {
      root.removeProperty('--side-w');
    };
  }, [collapsed, phone]);

  const toggle = () => {
    const next = !collapsed;
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      // Storage blocked: the choice lasts for this visit only.
    }
    setLocal(next);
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
    badge: !dice.open && dice.unseen > 0 ? dice.unseen : undefined,
    onClick: () => setDiceOpen(!dice.open),
  };

  const items: SidebarItem[] = isGm
    ? [
        { ...link('grupo', 'home', 'Grupo', '/', true), active: pathname === '/' || onSheet },
        link('calendario', 'calendar', 'Calendário', '/calendario'),
        link('npcs', 'npcs', 'Personagens', '/npcs'),
        link('compendio', 'compendium', 'Compêndio', '/compendio'),
        diceItem,
        { section: 'Sessão' },
        link('combate', 'combat', 'Combate', '/mestre/combate'),
        link('midia', 'media', 'Mídia', '/mestre/midia'),
        link('handouts', 'handouts', 'Handouts', '/mestre/handouts'),
        link('acoes', 'actions', 'Ações', '/mestre/acoes'),
        { section: 'Mundo' },
        link('fichas-npc', 'sheet', 'Fichas de NPC', '/mestre/fichas-npc'),
        link('confidentes', 'confidants', 'Confidentes', '/mestre/confidentes'),
        link('listas', 'lists', 'Listas', '/mestre/listas'),
        { section: 'Administração' },
        link('jogadores', 'players', 'Jogadores', '/mestre/jogadores'),
        link('backup', 'backup', 'Backup', '/mestre/backup'),
        link('consumo', 'usage', 'Consumo', '/mestre/consumo'),
      ]
    : [
        link('inicio', 'home', 'Início', '/', true),
        { ...link('ficha', 'sheet', 'Minha ficha', '/ficha'), active: onSheet },
        link('calendario', 'calendar', 'Calendário', '/calendario'),
        link('npcs', 'npcs', 'Personagens', '/npcs'),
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
          status={collapsed ? undefined : <CalendarBadge />}
        />
      </div>
      <div className="shell-page">
        <OfflineBanner />
        <CombatBanner />
        <main className="shell-main">
          {/* Each page fades and rises in; the sheet's tabs don't count as a new page. */}
          <div key={pageKey(pathname)} className="shell-route">
            <ScreenErrorBoundary resetKey={pathname}>
              <Suspense fallback={<PageSkeleton />}>
                <Outlet />
              </Suspense>
            </ScreenErrorBoundary>
          </div>
        </main>
      </div>
      <MobileNav
        // The dice drawer lights its own button while it is open.
        items={items.map((it) =>
          'id' in it && it.id === 'dados' ? { ...it, active: dice.open } : it,
        )}
        footer={footer}
        bar={isGm ? ['grupo', 'combate', 'midia'] : ['ficha', 'npcs', 'dados']}
        short={{ ficha: 'Ficha' }}
        head={<CalendarBadge />}
      />
    </div>
  );
}

/** While a page's code loads: a sheet-shaped placeholder, not a jump. */
export function PageSkeleton() {
  return (
    <Loading>
      <SkeletonHead />
      <SkeletonSheet lines={4} />
    </Loading>
  );
}

/** The sheet loading: portrait beside the name and identity, the tabs, a sheet below. */
export function SheetSkeleton() {
  return (
    <Loading>
      <div className="vg-sk-sheet">
        <div className="vg-sk-sheet-head">
          <Skeleton width={170} height={210} />
          <div className="vg-sk-sheet-id">
            <Skeleton width={120} height={12} />
            <Skeleton width="60%" height={48} />
            <Skeleton width="100%" height={10} />
            <Skeleton width="100%" height={10} />
          </div>
        </div>
        <div className="vg-sk-tabs">
          {[96, 120, 140, 104].map((w) => (
            <Skeleton key={w} width={w} height={34} />
          ))}
        </div>
        <SkeletonSheet lines={5} />
      </div>
    </Loading>
  );
}
