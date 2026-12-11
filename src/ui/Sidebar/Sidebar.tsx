import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
} from 'react';
import { Link } from 'react-router';
import { cx } from '../cx';
import { Icon, type IconName } from '../Icon';
import './Sidebar.css';

export type SidebarLink = {
  id: string;
  icon: IconName;
  label: string;
  /** Route to open. Without it the item is a button (onClick). */
  to?: string;
  onClick?: () => void;
  /** A count (or short text); collapsed, it becomes a small pip. */
  badge?: ReactNode;
  active?: boolean;
};
export type SidebarSection = { section: string };
export type SidebarItem = SidebarLink | SidebarSection;

/**
 * The notebook's bookmark ribbons. The lit ribbon slides from the old item to the new one;
 * collapsing fades the labels first, then narrows the strip to icons.
 */
export function Sidebar({
  items,
  collapsed = false,
  onToggle,
  status,
  footer,
  brandTo = '/',
  subtitle = 'noites ermas',
  className,
}: {
  items: readonly SidebarItem[];
  collapsed?: boolean;
  onToggle?: () => void;
  /** Something under the brand (presence, session state). */
  status?: ReactNode;
  /** Items at the bottom, above the collapse toggle (Minha conta, Sair). */
  footer?: readonly SidebarLink[];
  brandTo?: string;
  subtitle?: string;
  className?: string;
}) {
  const asideRef = useRef<HTMLElement>(null);
  const [lit, setLit] = useState<{ y: number; h: number; ready: boolean } | null>(null);
  const activeId = [...items, ...(footer ?? [])].find(
    (it): it is SidebarLink => 'id' in it && !!it.active,
  )?.id;

  const measure = useCallback(
    (follow: boolean) => {
      const el = activeId
        ? asideRef.current?.querySelector<HTMLElement>(`[data-ribbon="${CSS.escape(activeId)}"]`)
        : null;
      if (!el) {
        setLit(null);
        return;
      }
      // offsetTop is relative to the aside (position: relative); the first placement doesn't slide.
      const y = el.offsetTop;
      const h = el.offsetHeight;
      setLit((p) => (p && p.y === y && p.h === h ? p : { y, h, ready: p != null }));
      // When the bookmarks scroll (short screens), keep the lit one in view.
      const aside = asideRef.current;
      if (follow && aside && aside.scrollHeight > aside.clientHeight) {
        const bottom = y + h;
        if (y < aside.scrollTop) aside.scrollTop = y - 16;
        else if (bottom > aside.scrollTop + aside.clientHeight) {
          aside.scrollTop = bottom - aside.clientHeight + 16;
        }
      }
    },
    [activeId],
  );

  useLayoutEffect(() => {
    measure(true);
  }, [measure, collapsed, items, footer]);

  // Things above the bookmarks change height on their own (the calendar badge arriving, the
  // fonts loading, the window resizing): follow them so the lit ribbon stays on its bookmark.
  useEffect(() => {
    const aside = asideRef.current;
    if (!aside) return;
    const again = () => measure(false);
    void document.fonts?.ready.then(again);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(again);
    for (const child of Array.from(aside.children)) observer.observe(child);
    observer.observe(aside);
    return () => observer.disconnect();
  }, [measure]);

  const ribbon = (it: SidebarLink) => {
    const content = (
      <>
        <Icon name={it.icon} size={20} />
        <span className="vg-ribbon-label">{it.label}</span>
        {it.badge != null && (
          // Visual only: what the count stands for is announced elsewhere (e.g. roll toasts).
          <span className={cx('vg-ribbon-badge', collapsed && 'is-pip')} aria-hidden="true">
            {collapsed ? null : it.badge}
          </span>
        )}
      </>
    );
    const props = {
      className: cx('vg-ribbon', it.active && 'is-active'),
      'data-ribbon': it.id,
      'aria-current': it.active ? ('page' as const) : undefined,
      title: collapsed ? it.label : undefined,
    };
    return it.to ? (
      <Link key={it.id} to={it.to} onClick={it.onClick} {...props}>
        {content}
      </Link>
    ) : (
      <button key={it.id} type="button" onClick={it.onClick} {...props}>
        {content}
      </button>
    );
  };

  return (
    <aside ref={asideRef} className={cx('vg-side', collapsed && 'is-collapsed', className)}>
      {lit && (
        <span
          className={cx('vg-side-lit', lit.ready && 'is-ready')}
          style={{ '--y': `${lit.y}px`, '--h': `${lit.h}px` } as CSSProperties}
          aria-hidden="true"
        />
      )}
      <div className="vg-side-top">
        <Link className="vg-brand" to={brandTo} aria-label="Vagalumes, início">
          <span className="vg-brand-mark">
            <Icon name="firefly" size={26} />
          </span>
          <span className="vg-brand-text" aria-hidden="true">
            <span className="vg-brand-name">Vagalumes</span>
            <span className="vg-brand-sub">{subtitle}</span>
          </span>
        </Link>
        {/* At the top, so it is reachable even when the bookmarks don't fit the screen. */}
        {onToggle && (
          <button
            type="button"
            className="vg-side-toggle"
            onClick={onToggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Abrir marcadores' : 'Recolher marcadores'}
            title={collapsed ? 'Abrir' : 'Recolher'}
          >
            <Icon name={collapsed ? 'chevron-right' : 'chevron-left'} size={18} />
          </button>
        )}
      </div>
      {status && <div className="vg-side-status">{status}</div>}
      <nav className="vg-side-nav" aria-label="Principal">
        {items.map((it, i) =>
          'section' in it ? (
            collapsed ? (
              <hr key={`s${i}`} className="vg-side-rule" />
            ) : (
              <p key={`s${i}`} className="vg-side-section">
                {it.section}
              </p>
            )
          ) : (
            ribbon(it)
          ),
        )}
      </nav>
      <div className="vg-side-foot">{footer?.map(ribbon)}</div>
    </aside>
  );
}
