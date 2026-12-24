import { useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon } from '../Icon';
import './Tip.css';

/** Space kept between an open tip and the screen's edges. */
const EDGE = 8;

/**
 * A small "?" that shows its explanation on hover (after a short delay, so passing the mouse
 * doesn't flash it), at once on keyboard focus, or on a tap (touch screens). All explanatory
 * text goes here, never under a field. Before it opens, the text slides sideways if it would
 * cross an edge of the screen (phones: a "?" near the right edge).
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
  const wrap = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);

  // Measured on the way in (hover, focus, tap): the hidden text is laid out, centered on the "?".
  const fit = () => {
    const el = text.current;
    const box = wrap.current;
    if (!el || !box) return;
    box.style.setProperty('--tip-dx', '0px');
    const r = el.getBoundingClientRect();
    const w = document.documentElement.clientWidth;
    const dx = r.left < EDGE ? EDGE - r.left : r.right > w - EDGE ? w - EDGE - r.right : 0;
    box.style.setProperty('--tip-dx', `${Math.round(dx)}px`);
  };

  return (
    <span
      ref={wrap}
      className={cx('vg-tip', className)}
      style={{ '--tip-dx': '0px' } as CSSProperties}
      onPointerEnter={fit}
      onFocus={fit}
    >
      <button type="button" className="vg-tip-btn" aria-label={label} aria-describedby={id}>
        <Icon name="help" size={16} />
      </button>
      <span ref={text} role="tooltip" id={id} className="vg-tip-text">
        {children}
      </span>
    </span>
  );
}
