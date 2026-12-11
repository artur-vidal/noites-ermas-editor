import {
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cx } from '../cx';
import { Icon } from '../Icon';
import { useFieldControl } from './fieldContext';
import '../Button/Button.css';

/** Text on the ruled line. */
export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const field = useFieldControl(rest);
  return <input {...rest} {...field} className={cx('vg-input', className)} />;
}

/** A number in its own box (PV, attributes, points). */
export function NumberInput({
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const field = useFieldControl(rest);
  return (
    <input
      inputMode="numeric"
      {...rest}
      {...field}
      type="number"
      className={cx('vg-input', 'vg-input-num', className)}
    />
  );
}

export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const field = useFieldControl(rest);
  return <textarea {...rest} {...field} className={cx('vg-input', 'vg-textarea', className)} />;
}

export type SelectOption = string | { value: string; label: string; disabled?: boolean };

export function Select({
  options,
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { options?: readonly SelectOption[] }) {
  const field = useFieldControl(rest);
  return (
    <div className="vg-select">
      <select {...rest} {...field} className={cx('vg-input', className)}>
        {options?.map((o) =>
          typeof o === 'string' ? (
            <option key={o} value={o}>
              {o}
            </option>
          ) : (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ),
        )}
        {children}
      </select>
      <Icon name="chevron-right" size={16} className="vg-select-caret" />
    </div>
  );
}

/** A file picker styled as a secondary button, with the chosen file's name beside it. */
export function FileInput({
  buttonLabel = 'Escolher arquivo',
  emptyLabel = 'nenhum arquivo',
  className,
  onChange,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  buttonLabel?: ReactNode;
  emptyLabel?: ReactNode;
}) {
  const field = useFieldControl(rest);
  const [names, setNames] = useState('');
  return (
    <label className={cx('vg-file', className)}>
      <input
        {...rest}
        {...field}
        type="file"
        className="vg-file-input"
        onChange={(e) => {
          setNames([...(e.target.files ?? [])].map((f) => f.name).join(', '));
          onChange?.(e);
        }}
      />
      <span className="vg-btn vg-btn-secondary vg-btn-sm" aria-hidden="true">
        <Icon name="plus" size={16} />
        <span className="vg-btn-label">{buttonLabel}</span>
      </span>
      <span className={cx('vg-file-name', !names && 'is-empty')}>{names || emptyLabel}</span>
    </label>
  );
}
