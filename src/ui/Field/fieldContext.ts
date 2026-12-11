import { createContext, useContext } from 'react';

export type FieldContextValue = {
  /** id for the control, so the label points at it. */
  id: string;
  /** id of the error message, for aria-describedby. */
  errorId?: string;
  invalid: boolean;
};

export const FieldContext = createContext<FieldContextValue | null>(null);

/** Props a control inside a Field should merge: id, aria-invalid, aria-describedby. */
export function useFieldControl(own: { id?: string; 'aria-describedby'?: string }) {
  const field = useContext(FieldContext);
  if (!field) return { id: own.id, 'aria-describedby': own['aria-describedby'] };
  const describedBy = [own['aria-describedby'], field.errorId].filter(Boolean).join(' ');
  return {
    id: own.id ?? field.id,
    'aria-invalid': field.invalid || undefined,
    'aria-describedby': describedBy || undefined,
  };
}
