import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cx } from '../cx';
import { rovingKeyDown } from './roving';
import './SubTabs.css';

export type SubTabItem = { id: string; label: string; badge?: ReactNode };

/**
 * The pill switch inside a tab (Informações: Progresso / Inventário / Vínculos / Biografia).
 * The raised background slides under the chosen option.
 */
export function SubTabs({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: readonly SubTabItem[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  className?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number; ready: boolean } | null>(null);

  useLayoutEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(value)}"]`);
    if (!el) return;
    // The first measure places the pill without sliding; later ones slide.
    setPill((p) => ({ x: el.offsetLeft, w: el.offsetWidth, ready: p != null }));
  }, [value, items]);

  return (
    <div ref={listRef} className={cx('vg-subtabs', className)} role="tablist" aria-label={label}>
      {pill && (
        <span
          className={cx('vg-subtabs-pill', pill.ready && 'is-ready')}
          style={{ '--x': `${pill.x}px`, '--w': `${pill.w}px` } as CSSProperties}
          aria-hidden="true"
        />
      )}
      {items.map((t, i) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            data-tab={t.id}
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            className={cx('vg-subtab', on && 'is-active')}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => rovingKeyDown(e, items, i, onChange)}
          >
            {t.label}
            {t.badge}
          </button>
        );
      })}
    </div>
  );
}
