import type { ReactNode } from 'react';
import { cx } from '../cx';
import './Note.css';

export type NoteTone = 'ember' | 'pencil' | 'glow' | 'blood';

/** Handwriting in the margin ("salvo agora", warnings), with an optional arrow. */
export function Note({
  tone = 'ember',
  arrow = 'none',
  tilt,
  write = false,
  className,
  children,
}: {
  tone?: NoteTone;
  arrow?: 'none' | 'left' | 'right' | 'down';
  tilt?: 'left' | 'right';
  /** Writes itself in, left to right, like ink (use for status that just changed). */
  write?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const arrowEl =
    arrow === 'none' ? null : (
      <svg
        className={`vg-note-arrow vg-note-arrow-${arrow}`}
        viewBox="0 0 40 32"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M36 4C30 18 20 25 6 27M6 27l7-6M6 27l8 3"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  return (
    <span
      className={cx(
        'vg-note',
        `vg-note-${tone}`,
        tilt && `vg-tilt-${tilt}`,
        write && 'is-writing',
        className,
      )}
    >
      {(arrow === 'left' || arrow === 'down') && arrowEl}
      <span>{children}</span>
      {arrow === 'right' && arrowEl}
    </span>
  );
}
