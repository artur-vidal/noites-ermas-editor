import { createContext, useContext, type ReactNode } from 'react';

export type ToastTone = 'default' | 'glow' | 'blood';

export type ToastOptions = {
  /** Main content: a short line, or a custom block (a roll result). */
  content: ReactNode;
  /** `glow` for great news (a critical), `blood` for a failure that matters. */
  tone?: ToastTone;
  /** ms before it leaves on its own; 0 keeps it until closed. Default 6000. */
  duration?: number;
};

export type ToastApi = {
  show: (options: ToastOptions) => string;
  dismiss: (id: string) => void;
};

export const ToastContext = createContext<ToastApi | null>(null);

/** `const toast = useToast(); toast.show({ content: 'Salvo.' })`. Needs <ToastProvider>. */
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast needs <ToastProvider>');
  return ctx;
}
