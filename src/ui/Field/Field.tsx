import { useId, type ReactNode } from 'react';
import { cx } from '../cx';
import { Note } from '../Note/Note';
import { Tip } from '../Tip/Tip';
import { FieldContext } from './fieldContext';
import './Field.css';

/**
 * A line of a filled-in form: handwritten label, the value on the ruled line. The explanation
 * goes in a Tip beside the label; errors stay visible under the line.
 */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  edited = false,
  className,
  children,
}: {
  label: ReactNode;
  /** id of the control. Leave it out and the Field gives its control an id. */
  htmlFor?: string;
  /** Explanation, shown behind a "?". */
  hint?: ReactNode;
  error?: ReactNode;
  /** The value was overridden by hand ("editado à mão"). */
  edited?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const auto = useId();
  const id = htmlFor ?? `${auto}-control`;
  const errorId = error ? `${auto}-error` : undefined;
  return (
    <FieldContext.Provider value={{ id, errorId, invalid: !!error }}>
      <div className={cx('vg-field', !!error && 'has-error', className)}>
        <div className="vg-field-head">
          <label className="vg-field-label" htmlFor={id}>
            {label}
          </label>
          {/* Named just "Ajuda": the tip text is its description, and the field keeps its own
              name (a "Ajuda: Nome" button would also match searches for the field). */}
          {hint && <Tip>{hint}</Tip>}
        </div>
        <div className="vg-field-control">
          {children}
          {edited && (
            <Note className="vg-edited" arrow="left" tone="ember">
              editado à mão
            </Note>
          )}
        </div>
        {error && (
          <p id={errorId} className="vg-field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}
