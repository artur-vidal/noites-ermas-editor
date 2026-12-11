import { Button, Icon } from '../../ui';
import { useEffect, useRef, useState } from 'react';
import type { CompendiumEntry, CompendiumKind } from './compendium';
import { CompendiumBrowser } from './CompendiumBrowser';
import './compendium.css';

/** "Do compêndio" button that opens a search dialog; each pick calls `onPick`. */
export function CompendiumPicker({
  kinds,
  onPick,
  label = 'Do compêndio',
  title = 'Compêndio',
  pickLabel = 'Adicionar',
  closeOnPick = false,
  className = 'btn-ghost',
}: {
  kinds: CompendiumKind[];
  onPick: (e: CompendiumEntry) => void;
  label?: string;
  title?: string;
  pickLabel?: string;
  closeOnPick?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Icon name="compendium" size={16} />
        {label}
      </button>
      <dialog
        ref={ref}
        className="comp-dialog"
        aria-label={title}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) setOpen(false); // click on the backdrop
        }}
      >
        <header className="comp-dialog-head">
          <h2 className="card-title">{title}</h2>
          <Button variant="ghost" icon="close" aria-label="Fechar" onClick={() => setOpen(false)} />
        </header>
        {open && (
          <CompendiumBrowser
            kinds={kinds}
            pickLabel={pickLabel}
            autoFocus
            onPick={(e) => {
              onPick(e);
              if (closeOnPick) setOpen(false);
            }}
          />
        )}
      </dialog>
    </>
  );
}
