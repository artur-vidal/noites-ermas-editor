import { useId, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon } from '../Icon';
import './Tip.css';

/**
 * A small "?" that shows its explanation on hover (after a short delay, so passing the mouse
 * doesn't flash it) or at once on keyboard focus. All explanatory text goes here, never under
 * a field.
 */
export function Tip({
  label = 'Ajuda',
  className,
  children,
}: {
  /** Accessible name of the "?" button. */
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <span className={cx('vg-tip', className)}>
      <button type="button" className="vg-tip-btn" aria-label={label} aria-describedby={id}>
        <Icon name="help" size={16} />
      </button>
      <span role="tooltip" id={id} className="vg-tip-text">
        {children}
      </span>
    </span>
  );
}
