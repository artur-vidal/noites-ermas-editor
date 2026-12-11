import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../Icon';
import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary = the lantern, secondary = inked outline, ghost = pencil, danger = wax red. */
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  icon?: IconName;
  iconEnd?: IconName;
  children?: ReactNode;
};

/** Icon-only buttons must have an aria-label (checked in development). */
export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  iconEnd,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const iconOnly = !!icon && children == null;
  if (import.meta.env.DEV && iconOnly && !rest['aria-label'] && !rest['aria-labelledby']) {
    console.warn(`Button with icon "${icon}" and no text needs an aria-label.`);
  }
  const iconSize = size === 'sm' ? 16 : 18;
  return (
    <button
      type={type}
      {...rest}
      className={cx(
        'vg-btn',
        `vg-btn-${variant}`,
        `vg-btn-${size}`,
        iconOnly && 'vg-btn-icon',
        className,
      )}
    >
      {icon && <Icon name={icon} size={iconSize} />}
      {children != null && <span className="vg-btn-label">{children}</span>}
      {iconEnd && <Icon name={iconEnd} size={iconSize} />}
    </button>
  );
}
