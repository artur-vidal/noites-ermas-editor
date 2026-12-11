import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../Button/Button';
import { cx } from '../cx';
import { Icon } from '../Icon';
import { DURATION, usePresence } from '../motion';
import './Dialog.css';

export type DialogTone = 'default' | 'danger';

/**
 * A note laid on the desk. Replaces window.confirm()/alert() (use useConfirm() for those).
 * The scrim fades, the note drops and settles; `danger` adds the wax seal, which stamps on.
 * Focus moves into the note (Cancel first for danger), Tab stays inside, Esc cancels, and
 * focus returns to where it was on close.
 */
export function Dialog({
  open,
  title,
  children,
  onConfirm,
  onCancel,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'default',
  hideCancel = false,
  busy = false,
}: {
  open: boolean;
  title: ReactNode;
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  tone?: DialogTone;
  /** Only one button (an alert). */
  hideCancel?: boolean;
  /** Disables the buttons while the action runs. */
  busy?: boolean;
}) {
  const state = usePresence(open, DURATION.fast);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const danger = tone === 'danger';
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const focusable = [
        ...panel.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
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
    <div className="vg-dialog-layer" data-state={state}>
      <div className="vg-scrim" onClick={busy ? undefined : onCancel} />
      <div
        ref={panel}
        className={cx('vg-dialog', danger && 'vg-dialog-danger')}
        role={danger ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={children != null ? bodyId : undefined}
      >
        {danger && (
          <span className="vg-seal" aria-hidden="true">
            <Icon name="alert" size={22} />
          </span>
        )}
        <h2 id={titleId} className="vg-dialog-title">
          {title}
        </h2>
        {children != null && (
          <div id={bodyId} className="vg-dialog-body">
            {children}
          </div>
        )}
        <div className="vg-dialog-actions">
          {!hideCancel && (
            <Button
              variant="ghost"
              onClick={onCancel}
              disabled={busy}
              data-autofocus={danger ? true : undefined}
            >
              {cancelLabel}
            </Button>
          )}
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={onConfirm}
            disabled={busy}
            data-autofocus={danger && !hideCancel ? undefined : true}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
