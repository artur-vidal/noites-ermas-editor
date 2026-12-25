import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../cx';
import { DURATION, usePresence } from '../motion';
import './BottomSheet.css';
import { useSheetDrag } from './useSheetDrag';

const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * A sheet that rises from the bottom of the screen (phones): the "Mais" menu, the dice, the
 * combat panel. The scrim fades and the sheet slides up (transform only); Esc or a tap on the
 * scrim closes it, so does dragging it down (useSheetDrag), Tab stays inside, and focus returns
 * to where it was on close. `aboveBar`
 * leaves the phone's bottom bar uncovered and usable.
 */
export function BottomSheet({
  open,
  onClose,
  label,
  children,
  aboveBar = false,
  tall = false,
  className,
}: {
  open: boolean;
  onClose: () => void;
  /** Accessible name of the sheet. */
  label: string;
  children: ReactNode;
  aboveBar?: boolean;
  /** Reaches near the top of the screen (long content) instead of fitting its content. */
  tall?: boolean;
  className?: string;
}) {
  const state = usePresence(open, DURATION.base);
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useSheetDrag(panel, body, onClose, state !== 'closed');
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]');
    (first ?? panel.current)?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const focusable = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const head = focusable[0];
      const tail = focusable[focusable.length - 1];
      if (!head || !tail) return;
      if (e.shiftKey && document.activeElement === head) {
        e.preventDefault();
        tail.focus();
      } else if (!e.shiftKey && document.activeElement === tail) {
        e.preventDefault();
        head.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);

  if (state === 'closed') return null;
  return createPortal(
    <div className={cx('vg-bsheet-layer', aboveBar && 'is-above-bar')} data-state={state}>
      <div className="vg-bsheet-scrim" onClick={onClose} />
      <div
        ref={panel}
        className={cx('vg-bsheet', tall && 'is-tall', className)}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
      >
        <span className="vg-bsheet-grab" aria-hidden="true" />
        <div ref={body} className="vg-bsheet-body">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
