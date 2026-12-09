import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { useField, useSheetActions } from './context';
import type { Path } from './path';
import type { Num } from './schema';
import { Toggle } from '../../ui/LocalFirstInputs';

interface BaseProps {
  path: Path;
  label?: ReactNode;
  /** Hide the label visually but keep it for screen readers. */
  srLabel?: string;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
  inputClassName?: string;
}

function Label({ id, label, srLabel }: { id: string; label?: ReactNode; srLabel?: string }) {
  if (label) {
    return (
      <label className="label" htmlFor={id}>
        {label}
      </label>
    );
  }
  if (srLabel) {
    return (
      <label className="sr-only" htmlFor={id}>
        {srLabel}
      </label>
    );
  }
  return null;
}

/**
 * Text input. If `auto` is given, an empty field shows the computed text (e.g. a social title)
 * and typing replaces it; ↺ clears the override.
 */
export function TextField({
  path,
  label,
  srLabel,
  placeholder,
  className,
  style,
  inputClassName,
  auto,
}: BaseProps & { auto?: string }) {
  const id = useId();
  const [value, setValue] = useField<string>(path);
  const { flush } = useSheetActions();
  const isAuto = auto !== undefined && !value;
  return (
    <div className={className} style={style}>
      <Label id={id} label={label} srLabel={srLabel} />
      <div className="num-wrap">
        <input
          id={id}
          className={`input ${isAuto ? 'is-auto' : ''} ${inputClassName ?? ''}`}
          value={value ?? ''}
          placeholder={isAuto ? auto : placeholder}
          title={isAuto ? 'Automático. Digite para substituir.' : undefined}
          onChange={(e) => setValue(e.target.value)}
          onBlur={flush}
        />
        {auto !== undefined && !isAuto && (
          <button
            type="button"
            className="num-reset"
            title={`Voltar ao automático (${auto})`}
            aria-label="Voltar ao valor automático"
            onClick={() => setValue('', 0)}
          >
            ↺
          </button>
        )}
      </div>
    </div>
  );
}

export function TextArea({
  path,
  label,
  srLabel,
  placeholder,
  className,
  style,
  rows = 3,
}: BaseProps & { rows?: number }) {
  const id = useId();
  const [value, setValue] = useField<string>(path);
  const { flush } = useSheetActions();
  return (
    <div className={className} style={style}>
      <Label id={id} label={label} srLabel={srLabel} />
      <textarea
        id={id}
        className="input"
        rows={rows}
        value={value ?? ''}
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onBlur={flush}
      />
    </div>
  );
}

function parseNum(text: string): Num | undefined {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Number input that tolerates partial typing ("-", "") and stores `null` when empty.
 * If `auto` is given, an empty field shows the computed value and a ↺ button restores it.
 */
export function NumberField({
  path,
  label,
  srLabel,
  className,
  style,
  inputClassName,
  auto,
  placeholder,
  title,
  locked,
}: BaseProps & {
  auto?: number;
  title?: string;
  /** Read-only, with this explanation (e.g. only the GM may change it). */
  locked?: string;
}) {
  const id = useId();
  const [value, setValue] = useField<Num>(path);
  const { flush } = useSheetActions();
  // What the user is typing ("-", "1,") and the stored value it corresponds to. If the stored
  // value changes from elsewhere (the GM, another tab), the draft is dropped and the new value shows.
  const [draft, setDraft] = useState<{ text: string; base: Num | undefined } | null>(null);
  const isAuto = auto !== undefined && (value === null || value === undefined);
  const stored = value === null || value === undefined ? '' : String(value);
  const shown = draft && Object.is(draft.base, value) ? draft.text : stored;

  return (
    <div className={className} style={style}>
      <Label id={id} label={label} srLabel={srLabel} />
      <div className="num-wrap">
        <input
          id={id}
          className={`input num ${isAuto ? 'is-auto' : ''} ${inputClassName ?? ''}`}
          inputMode="decimal"
          readOnly={locked !== undefined}
          aria-readonly={locked !== undefined}
          value={shown}
          placeholder={isAuto ? String(auto) : placeholder}
          title={
            locked ??
            (isAuto ? `Automático${title ? ` (${title})` : ''}. Digite para substituir.` : title)
          }
          onFocus={() => setDraft({ text: shown, base: value })}
          onChange={(e) => {
            const n = parseNum(e.target.value);
            setDraft({ text: e.target.value, base: n !== undefined ? n : value });
            if (n !== undefined) setValue(n);
          }}
          onBlur={() => {
            setDraft(null);
            flush();
          }}
        />
        {auto !== undefined && !isAuto && locked === undefined && (
          <button
            type="button"
            className="num-reset"
            title={`Voltar ao automático (${auto})`}
            aria-label="Voltar ao valor automático"
            onClick={() => setValue(null, 0)}
          >
            ↺
          </button>
        )}
      </div>
    </div>
  );
}

export function SelectField({
  path,
  label,
  srLabel,
  options,
  className,
  style,
  placeholder = '—',
}: BaseProps & { options: readonly (string | { value: string; label: string })[] }) {
  const id = useId();
  const [value, setValue] = useField<string>(path);
  const opts = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const known = value === '' || opts.some((o) => o.value === value);
  return (
    <div className={className} style={style}>
      <Label id={id} label={label} srLabel={srLabel} />
      <select
        id={id}
        className="input"
        value={value ?? ''}
        onChange={(e) => setValue(e.target.value, 0)}
      >
        <option value="">{placeholder}</option>
        {!known && <option value={value}>{value}</option>}
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Free text with suggestions: pick from the list or type anything (homebrew-friendly). */
export function ComboField({
  path,
  label,
  srLabel,
  options,
  className,
  style,
  placeholder,
}: BaseProps & { options: readonly string[] }) {
  const listId = useId();
  const id = useId();
  const [value, setValue] = useField<string>(path);
  const { flush } = useSheetActions();
  return (
    <div className={className} style={style}>
      <Label id={id} label={label} srLabel={srLabel} />
      <input
        id={id}
        className="input"
        list={listId}
        value={value ?? ''}
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onBlur={flush}
      />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </div>
  );
}

export function CheckboxField({ path, label }: { path: Path; label: string }) {
  const [value, setValue] = useField<boolean>(path);
  return (
    <label className="check">
      <Toggle checked={Boolean(value)} onChecked={(v) => setValue(v, 0)} />
      <span>{label}</span>
    </label>
  );
}
