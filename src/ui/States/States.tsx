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
export function Loading({ variant = 'page' }: { variant?: 'page' | 'screen' }) {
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
      <Skeleton width="40%" height={36} />
      <Skeleton width="100%" />
      <Skeleton width="85%" />
      <Skeleton width="60%" />
    </div>
  );
}
