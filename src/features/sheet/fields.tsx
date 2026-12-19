import { memo, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { useField, useSheetActions } from './context';
import type { Path } from './path';
import type { Num } from './schema';
import { Icon } from '../../ui';
import { Toggle } from '../../ui/LocalFirstInputs';
import { useRemoteFlash } from './useRemoteFlash';
import '../../ui/Field/Field.css';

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

/** One prop, compared by content when it's a plain array or object (paths, options, styles). */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  }
  if (
    a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    Object.getPrototypeOf(a) === Object.prototype &&
    Object.getPrototypeOf(b) === Object.prototype &&
    !('$$typeof' in a)
  ) {
    const ka = Object.keys(a);
    const rb = b as Record<string, unknown>;
    return (
      ka.length === Object.keys(b).length &&
      ka.every((k) => Object.is((a as Record<string, unknown>)[k], rb[k]))
    );
  }
  return false;
}

/**
 * Field props are equal when every prop is; call sites pass inline paths and option lists, so
 * those are compared by content. Fields read their own value from the sheet, so a field whose
 * props didn't change can skip its parent's re-render (a keystroke elsewhere, a dice roll).
 */
function sameFieldProps<P extends object>(a: P, b: P): boolean {
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const keys = Object.keys(ra);
  return (
    keys.length === Object.keys(rb).length && keys.every((k) => k in rb && sameValue(ra[k], rb[k]))
  );
}

function Label({ id, label, srLabel }: { id: string; label?: ReactNode; srLabel?: string }) {
  if (label) {
    return (
      <label className="vg-field-label" htmlFor={id}>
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

/** The field's wrapper: the ruled-line look, plus the glow when someone else changed it. */
function FieldShell({
  path,
  className,
  style,
  children,
}: {
  path: Path;
  className?: string;
  style?: CSSProperties;
  children: (clearFlash: () => void) => ReactNode;
}) {
  const { flash, clear } = useRemoteFlash(path);
  return (
    <div
      className={`vg-field sheet-field ${flash ? 'is-remote' : ''} ${className ?? ''}`}
      style={style}
    >
      {children(clear)}
    </div>
  );
}

function ResetButton({ auto, onReset }: { auto: string | number; onReset: () => void }) {
  return (
    <button
      type="button"
      className="sheet-reset"
      title={`Voltar ao automático (${auto})`}
      aria-label="Voltar ao valor automático"
      onClick={onReset}
    >
      <Icon name="history" size={14} />
    </button>
  );
}

/**
 * Text input. If `auto` is given, an empty field shows the computed text (e.g. a social title)
 * and typing replaces it; the reset button clears the override.
 */
export const TextField = memo(function TextField({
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
    <FieldShell path={path} className={className} style={style}>
      {(clear) => (
        <>
          <Label id={id} label={label} srLabel={srLabel} />
          <div className="vg-field-control sheet-control">
            <input
              id={id}
              className={`vg-input ${isAuto ? 'is-auto' : ''} ${inputClassName ?? ''}`}
              value={value ?? ''}
              placeholder={isAuto ? auto : placeholder}
              title={isAuto ? 'Automático. Digite para substituir.' : undefined}
              onFocus={clear}
              onChange={(e) => setValue(e.target.value)}
              onBlur={flush}
            />
            {auto !== undefined && !isAuto && (
              <ResetButton auto={auto} onReset={() => setValue('', 0)} />
            )}
          </div>
        </>
      )}
    </FieldShell>
  );
}, sameFieldProps);

export const TextArea = memo(function TextArea({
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
    <FieldShell path={path} className={className} style={style}>
      {(clear) => (
        <>
          <Label id={id} label={label} srLabel={srLabel} />
          <textarea
            id={id}
            className="vg-input vg-textarea"
            rows={rows}
            value={value ?? ''}
            placeholder={placeholder}
            onFocus={clear}
            onChange={(e) => setValue(e.target.value)}
            onBlur={flush}
          />
        </>
      )}
    </FieldShell>
  );
}, sameFieldProps);

function parseNum(text: string): Num | undefined {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Number in its own box. Tolerates partial typing ("-", "") and stores `null` when empty.
 * If `auto` is given, an empty field shows the computed value and a reset button restores it.
 */
export const NumberField = memo(function NumberField({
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
    <FieldShell path={path} className={className} style={style}>
      {(clear) => (
        <>
          <Label id={id} label={label} srLabel={srLabel} />
          <div className="vg-field-control sheet-control">
            <input
              id={id}
              className={`vg-input vg-input-num ${isAuto ? 'is-auto' : ''} ${locked !== undefined ? 'is-locked' : ''} ${inputClassName ?? ''}`}
              inputMode="decimal"
              readOnly={locked !== undefined}
              aria-readonly={locked !== undefined}
              value={shown}
              placeholder={isAuto ? String(auto) : placeholder}
              title={
                locked ??
                (isAuto
                  ? `Automático${title ? ` (${title})` : ''}. Digite para substituir.`
                  : title)
              }
              onFocus={() => {
                clear();
                setDraft({ text: shown, base: value });
              }}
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
              <ResetButton auto={auto} onReset={() => setValue(null, 0)} />
            )}
          </div>
        </>
      )}
    </FieldShell>
  );
}, sameFieldProps);

export const SelectField = memo(function SelectField({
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
    <FieldShell path={path} className={className} style={style}>
      {(clear) => (
        <>
          <Label id={id} label={label} srLabel={srLabel} />
          <div className="vg-select">
            <select
              id={id}
              className="vg-input"
              value={value ?? ''}
              onFocus={clear}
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
            <Icon name="chevron-right" size={16} className="vg-select-caret" />
          </div>
        </>
      )}
    </FieldShell>
  );
}, sameFieldProps);

/** Free text with suggestions: pick from the list or type anything (homebrew-friendly). */
export const ComboField = memo(function ComboField({
  path,
  label,
  srLabel,
  options,
  className,
  style,
  placeholder,
  inputClassName,
}: BaseProps & { options: readonly string[] }) {
  const listId = useId();
  const id = useId();
  const [value, setValue] = useField<string>(path);
  const { flush } = useSheetActions();
  return (
    <FieldShell path={path} className={className} style={style}>
      {(clear) => (
        <>
          <Label id={id} label={label} srLabel={srLabel} />
          <input
            id={id}
            className={`vg-input ${inputClassName ?? ''}`}
            list={listId}
            value={value ?? ''}
            placeholder={placeholder}
            onFocus={clear}
            onChange={(e) => setValue(e.target.value)}
            onBlur={flush}
          />
          <datalist id={listId}>
            {options.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </>
      )}
    </FieldShell>
  );
}, sameFieldProps);

export const CheckboxField = memo(function CheckboxField({
  path,
  label,
}: {
  path: Path;
  label: string;
}) {
  const [value, setValue] = useField<boolean>(path);
  return (
    <label className="check sheet-check">
      <Toggle checked={Boolean(value)} onChecked={(v) => setValue(v, 0)} />
      <span>{label}</span>
    </label>
  );
}, sameFieldProps);
