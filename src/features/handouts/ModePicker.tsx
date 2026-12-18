import type { HandoutMode } from './handouts';

const MODES: { value: HandoutMode; label: string; hint: string }[] = [
  { value: 'item', label: 'Item', hint: 'imagem inclinada ao lado do texto' },
  { value: 'ser', label: 'Ser', hint: 'imagem em cima, texto embaixo' },
];

/** How the handout is laid out on the players' screens. */
export function ModePicker({
  value,
  onChange,
  disabled,
}: {
  value: HandoutMode;
  onChange: (v: HandoutMode) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="handout-recipients handout-mode" disabled={disabled}>
      <legend className="vg-field-label">Tipo</legend>
      {MODES.map((m) => (
        <label key={m.value} className="handout-radio">
          <input type="radio" checked={value === m.value} onChange={() => onChange(m.value)} />
          {m.label}
          <span className="small handout-mode-hint">{m.hint}</span>
        </label>
      ))}
    </fieldset>
  );
}
