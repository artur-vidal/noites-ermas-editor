import type { CSSProperties, ReactNode } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../Icon';
import './States.css';

/** A shimmering placeholder block while content loads. Wrap a group in aria-busy. */
export function Skeleton({
  width = '100%',
  height = 18,
  className,
}: {
  width?: number | string;
  height?: number | string;
  className?: string;
}) {
  return (
    <span
      className={cx('vg-skeleton', className)}
      style={{ width, height } as CSSProperties}
      aria-hidden="true"
    />
  );
}

/** An empty list or page: a firefly, one line in the lore voice, and what to do next. */
export function EmptyState({
  title,
  icon = 'firefly',
  action,
  className,
  children,
}: {
  title: ReactNode;
  icon?: IconName;
  action?: ReactNode;
  className?: string;
  /** One short line saying why it's empty or what makes things appear. */
  children?: ReactNode;
}) {
  return (
    <div className={cx('vg-empty', className)}>
      <span className="vg-empty-icon">
        <Icon name={icon} size={44} />
      </span>
      <p className="vg-empty-title lore">{title}</p>
      {children && <p className="vg-empty-text small">{children}</p>}
      {action}
    </div>
  );
}

export type BannerTone = 'ember' | 'blood' | 'tide';

/** A strip across the top of the page: offline, errors, session notices. Slides down in. */
export function Banner({
  tone = 'ember',
  icon = 'alert',
  title,
  action,
  className,
  children,
}: {
  tone?: BannerTone;
  icon?: IconName;
  title: ReactNode;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cx('vg-banner', `vg-banner-${tone}`, className)} role="status">
      <span className="vg-banner-icon">
        <Icon name={icon} size={20} />
      </span>
      <div className="vg-banner-text">
        <span className="body-strong">{title}</span>
        {children && <span className="small vg-banner-detail">{children}</span>}
      </div>
      {action}
    </div>
  );
}

/**
 * Something is still loading. `page`: a title and a few lines of skeleton where the content
 * will be. `screen`: the whole app is starting, a single firefly in the middle of the desk.
 */
export function Loading({
  variant = 'page',
  children,
}: {
  variant?: 'page' | 'screen';
  /** The shape of what is loading (SkeletonRows, SkeletonCards…); a few lines otherwise. */
  children?: ReactNode;
}) {
  if (variant === 'screen') {
    return (
      <div className="vg-loading-screen" role="status">
        <span className="vg-loading-firefly" aria-hidden="true">
          <Icon name="firefly" size={44} />
        </span>
        <span className="vg-sr">Carregando…</span>
      </div>
    );
  }
  return (
    <div className="vg-loading" role="status" aria-busy="true">
      <span className="vg-sr">Carregando…</span>
      {children ?? (
        <>
          <Skeleton width="40%" height={36} />
          <Skeleton width="100%" />
          <Skeleton width="85%" />
          <Skeleton width="60%" />
        </>
      )}
    </div>
  );
}

/* ---------- Skeletons shaped like what loads ---------- */

/** A page heading: the eyebrow and the title. */
export function SkeletonHead() {
  return (
    <div className="vg-sk-head" aria-hidden="true">
      <Skeleton width={180} height={12} />
      <Skeleton width={260} height={40} />
    </div>
  );
}

/**
 * List rows, ruled like the real ones. `lead`: a square at the start (icon, checkbox, number);
 * `trail`: something at the end (source, a button); `sheets`: each row is a small sheet.
 */
export function SkeletonRows({
  rows = 5,
  lead,
  trail = false,
  sheets = false,
  lines = 2,
}: {
  rows?: number;
  lead?: number;
  trail?: boolean;
  sheets?: boolean;
  lines?: 1 | 2;
}) {
  return (
    <div className={cx('vg-sk-rows', sheets && 'is-sheets')} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="vg-sk-row">
          {lead && <Skeleton width={lead} height={lead} />}
          <span className="vg-sk-lines">
            <Skeleton width={`${55 - (i % 3) * 10}%`} height={14} />
            {lines === 2 && <Skeleton width={`${35 + (i % 2) * 15}%`} height={10} />}
          </span>
          {trail && <Skeleton width={72} height={12} />}
        </div>
      ))}
    </div>
  );
}

/** Cards in a grid: an eyebrow, a name and two meters, like the party's sheets. */
export function SkeletonCards({ count = 3, min = 240 }: { count?: number; min?: number }) {
  return (
    <div
      className="vg-sk-cards"
      style={{ '--min': `${min}px` } as CSSProperties}
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="vg-sk-card">
          <Skeleton width="45%" height={10} />
          <Skeleton width="70%" height={26} />
          <Skeleton width="100%" height={8} />
          <Skeleton width="100%" height={8} />
        </div>
      ))}
    </div>
  );
}

/** A sheet of paper with a title and some lines (a card still loading). */
export function SkeletonSheet({ lines = 3 }: { lines?: number }) {
  return (
    <div className="vg-sk-card" aria-hidden="true">
      <Skeleton width="40%" height={24} />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={`${90 - i * 15}%`} height={12} />
      ))}
    </div>
  );
}
