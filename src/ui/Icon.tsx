import { ICONS, type IconName } from './icons';

export type { IconName };

type IconProps = {
  name: IconName;
  /** Pixel size of the 24×24 glyph. */
  size?: number;
  /** Accessible name. Without it the icon is decorative (hidden from screen readers). */
  label?: string;
  className?: string;
};

/** One glyph from the Vagalumes set: 24×24, 1.75 stroke, round caps, in currentColor. */
export function Icon({ name, size = 20, label, className }: IconProps) {
  return (
    <svg
      className={className ? `vg-icon ${className}` : 'vg-icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {ICONS[name]}
    </svg>
  );
}
