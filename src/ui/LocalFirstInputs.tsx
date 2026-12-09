import type { InputHTMLAttributes } from 'react';
import { useLocalFirst } from './useLocalFirst';

type Rest = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'checked' | 'value' | 'onChange'>;

/** Checkbox that flips on the next frame; `onChecked` runs after the paint. */
export function Toggle({
  checked,
  onChecked,
  ...rest
}: Rest & { checked: boolean; onChecked: (checked: boolean) => void }) {
  const [shown, change] = useLocalFirst(checked, onChecked);
  return (
    <input type="checkbox" checked={shown} onChange={(e) => change(e.target.checked)} {...rest} />
  );
}

/** Range slider that follows the thumb immediately; `onValue` runs at most once per frame. */
export function Slider({
  value,
  onValue,
  ...rest
}: Rest & { value: number; onValue: (value: number) => void }) {
  const [shown, change] = useLocalFirst(value, onValue);
  return (
    <input type="range" value={shown} onChange={(e) => change(Number(e.target.value))} {...rest} />
  );
}
