import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dialog } from './Dialog';
import { ConfirmContext, type ConfirmOptions } from './confirmContext';

type Pending = ConfirmOptions & { alert: boolean };

/** Hosts the one confirmation dialog of the app; see useConfirm() / useAlert(). */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Kept after closing so the note doesn't go blank while it animates out.
  const [options, setOptions] = useState<Pending | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const ask = useCallback((opts: ConfirmOptions, alert: boolean) => {
    resolver.current?.(false);
    setOptions({ ...opts, alert });
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (ok: boolean) => {
    setOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  };

  const value = useMemo(
    () => ({
      confirm: (o: ConfirmOptions) => ask(o, false),
      alert: (o: ConfirmOptions) => ask(o, true),
    }),
    [ask],
  );

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {options && (
        <Dialog
          open={open}
          title={options.title}
          tone={options.tone}
          confirmLabel={options.confirmLabel ?? (options.alert ? 'Ok' : 'Confirmar')}
          cancelLabel={options.cancelLabel}
          hideCancel={options.alert}
          onConfirm={() => close(true)}
          onCancel={() => close(false)}
        >
          {typeof options.body === 'string' ? <p>{options.body}</p> : options.body}
        </Dialog>
      )}
    </ConfirmContext.Provider>
  );
}
