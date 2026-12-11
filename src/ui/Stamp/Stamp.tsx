import { useRef, useState, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../Icon';
import { animateOut, DURATION } from '../motion';
import './Stamp.css';

export type StampTone = 'neutral' | 'glow' | 'ember' | 'tide' | 'blood';

/**
 * A rubber stamp for states, conditions, types and tags. `appear` presses it in (use it for a
 * stamp that was just applied, not for everything on page load). Removing fades and shrinks it
 * before `onRemove` runs.
 */
export function Stamp({
  tone = 'neutral',
  icon,
  appear = false,
  onRemove,
  removeLabel,
  className,
  children,
}: {
  tone?: StampTone;
  icon?: IconName;
  appear?: boolean;
  onRemove?: () => void;
  /** Accessible name of the remove button. Default: "Remover <text>". */
  removeLabel?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [leaving, setLeaving] = useState(false);

  const remove = () => {
    if (!onRemove || leaving) return;
    setLeaving(true);
    animateOut(
      ref.current,
      [
        { opacity: 1, scale: 1 },
        { opacity: 0, scale: 0.85 },
      ],
      DURATION.fast,
      onRemove,
    );
  };

  return (
    <span
      ref={ref}
      className={cx('vg-stamp', `vg-stamp-${tone}`, appear && 'is-pressed', className)}
    >
      {icon && <Icon name={icon} size={14} />}
      <span>{children}</span>
      {onRemove && (
        <button
          type="button"
          className="vg-stamp-x"
          onClick={remove}
          disabled={leaving}
          aria-label={
            removeLabel ?? `Remover ${typeof children === 'string' ? children : ''}`.trim()
          }
        >
          <Icon name="close" size={12} />
        </button>
      )}
    </span>
  );
}
