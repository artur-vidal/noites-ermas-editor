import { useId, useState, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../Icon';
import { rovingKeyDown } from './roving';
import './Tabs.css';

export type TabItem = { id: string; label: string; icon?: IconName; count?: number };

/**
 * Index dividers on top of a sheet. The open divider rises; the panel (children) slides in
 * from the side of the newly chosen tab. Keyboard: ←/→, Home, End.
 */
export function Tabs({
  items,
  value,
  onChange,
  label,
  className,
  children,
}: {
  items: readonly TabItem[];
  value: string;
  onChange: (id: string) => void;
  /** Accessible name of the tab list ("Seções da ficha"). */
  label: string;
  className?: string;
  /** The open tab's content. When given, it is wrapped in the tabpanel. */
  children?: ReactNode;
}) {
  const base = useId();
  const index = items.findIndex((t) => t.id === value);
  // Which side the new panel comes from: derived from the previous tab's position.
  const [prev, setPrev] = useState({ value, index, dir: 'none' as 'left' | 'right' | 'none' });
  if (prev.value !== value) {
    setPrev({ value, index, dir: index > prev.index ? 'right' : 'left' });
  }

  return (
    <>
      <div className={cx('vg-tabs', className)} role="tablist" aria-label={label}>
        {items.map((t, i) => {
          const on = t.id === value;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`${base}-tab-${t.id}`}
              aria-controls={children != null ? `${base}-panel` : undefined}
              data-tab={t.id}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              className={cx('vg-tab', on && 'is-active')}
              onClick={() => onChange(t.id)}
              onKeyDown={(e) => rovingKeyDown(e, items, i, onChange)}
            >
              {t.icon && <Icon name={t.icon} size={18} />}
              <span>{t.label}</span>
              {t.count != null && <span className="vg-tab-count">{t.count}</span>}
            </button>
          );
        })}
      </div>
      {/* No aria-labelledby on purpose: a panel named "Classe" would also match searches for
          the "Classe" field inside it. The tabs point here with aria-controls. */}
      {children != null && (
        <div
          key={value}
          role="tabpanel"
          id={`${base}-panel`}
          className="vg-tabpanel"
          data-from={prev.dir}
        >
          {children}
        </div>
      )}
    </>
  );
}
