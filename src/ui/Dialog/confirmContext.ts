import { createContext, useContext, type ReactNode } from 'react';
import type { DialogTone } from './Dialog';

export type ConfirmOptions = {
  title: ReactNode;
  body?: ReactNode;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  tone?: DialogTone;
};

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

export const ConfirmContext = createContext<{ confirm: ConfirmFn; alert: ConfirmFn } | null>(null);

/**
 * `const confirm = useConfirm(); if (!(await confirm({ title, tone: 'danger' }))) return;`
 * Replaces window.confirm(). Needs <ConfirmProvider> above.
 */
export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm needs <ConfirmProvider>');
  return ctx.confirm;
}

/** Replaces window.alert(): one button, resolves when closed. */
export function useAlert(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useAlert needs <ConfirmProvider>');
  return ctx.alert;
}
