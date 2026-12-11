import type { CSSProperties, ElementType, HTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cx } from '../cx';
import { Note } from '../Note/Note';
import { Squiggle } from './Squiggle';
import './Card.css';

export type CardTone = 'default' | 'lit' | 'sunken';

type CardProps = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  tone?: CardTone;
  eyebrow?: ReactNode;
  title?: ReactNode;
  /** Buttons on the right of the title. */
  actions?: ReactNode;
  /** A handwritten note in the top-right corner. */
  note?: ReactNode;
  /** Tape on top: only for the one hero sheet of a screen (handouts). */
  tape?: boolean;
  /** Fade and rise in on first load; the number is the position in its list (stagger). */
  appear?: boolean | number;
  as?: ElementType;
  className?: string;
  children?: ReactNode;
};

/** A sheet of paper on the desk. */
export function Card({
  tone = 'default',
  eyebrow,
  title,
  actions,
  note,
  tape = false,
  appear,
  as: Tag = 'section',
  className,
  children,
  ...rest
}: CardProps) {
  const head = (title || eyebrow || actions) && (
    <header className="vg-card-head">
      <div className="vg-card-titles">
        {eyebrow && <p className="vg-card-eyebrow">{eyebrow}</p>}
        {title && (
          <h2 className="vg-card-title">
            <span>{title}</span>
            <Squiggle />
          </h2>
        )}
      </div>
      {actions && <div className="vg-card-actions">{actions}</div>}
    </header>
  );
  const style = typeof appear === 'number' ? ({ '--i': appear } as CSSProperties) : undefined;
  return (
    <Tag
      {...rest}
      className={cx(
        'vg-card',
        `vg-card-${tone}`,
        appear != null && appear !== false && 'vg-appear',
        className,
      )}
      style={style}
    >
      {tape && <span className="vg-tape" aria-hidden="true" />}
      {note && (
        <Note className="vg-card-note" tilt="right">
          {note}
        </Note>
      )}
      {head}
      <div className="vg-card-body">{children}</div>
    </Tag>
  );
}

/** A whole card that opens something (a character's sheet from the party view). */
export function CardLink({ className, children, ...rest }: LinkProps) {
  return (
    <Link {...rest} className={cx('vg-card-link', className as string)}>
      {children}
    </Link>
  );
}
