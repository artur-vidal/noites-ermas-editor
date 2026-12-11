import { useRef, type ReactNode } from 'react';
import { cx } from '../cx';
import { useFlipChildren } from '../motion/useFlipChildren';
import './Stamp.css';

/**
 * A row of stamps (conditions, buffs, types). When one is removed or added, the others glide
 * to their new place instead of jumping.
 */
export function StampList({
  label,
  className,
  children,
}: {
  /** Accessible name of the group ("Condições"). */
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFlipChildren(ref);
  return (
    <div
      ref={ref}
      className={cx('vg-stamps', className)}
      role={label ? 'group' : undefined}
      aria-label={label}
    >
      {children}
    </div>
  );
}
