import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon } from '../Icon';
import { animateOut, DURATION, useFlip } from '../motion';
import { ToastContext, type ToastOptions } from './toastContext';
import './Toast.css';

type Item = ToastOptions & { id: string };
const MAX = 4;
let seq = 0;

/** Hosts the toast stack (bottom-right). Newest at the bottom; at most 4 at once. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);

  const remove = useCallback((id: string) => {
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = useCallback((options: ToastOptions) => {
    const id = `t${++seq}`;
    setItems((list) => [...list, { ...options, id }].slice(-MAX));
    return id;
  }, []);

  const api = useMemo(() => ({ show, dismiss: remove }), [show, remove]);
  const flipRef = useFlip(items.map((t) => t.id).join(), { enter: false });

  return (
    <ToastContext.Provider value={api}>
      {children}
      <section className="vg-toasts" aria-label="Avisos" aria-live="polite">
        {items.map((t) => (
          <ToastCard key={t.id} item={t} onDone={remove} flipRef={flipRef(t.id)} />
        ))}
      </section>
    </ToastContext.Provider>
  );
}

function ToastCard({
  item,
  onDone,
  flipRef,
}: {
  item: Item;
  onDone: (id: string) => void;
  flipRef: (el: HTMLElement | null) => void;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const leaving = useRef(false);

  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    animateOut(
      el.current,
      [
        { opacity: 1, translate: '0 0' },
        { opacity: 0, translate: '32px 0' },
      ],
      DURATION.base,
      () => onDone(item.id),
    );
  }, [item.id, onDone]);

  useEffect(() => {
    const duration = item.duration ?? 6000;
    if (!duration) return;
    const t = setTimeout(leave, duration);
    return () => clearTimeout(t);
  }, [item.duration, leave]);

  return (
    <div
      ref={(node) => {
        el.current = node;
        flipRef(node);
      }}
      className={cx('vg-toast', item.tone && item.tone !== 'default' && `vg-toast-${item.tone}`)}
    >
      <div className="vg-toast-content">{item.content}</div>
      <button type="button" className="vg-toast-x" onClick={leave} aria-label="Fechar aviso">
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
