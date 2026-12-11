import { cx } from '../cx';

/** The hand-drawn underline under titles. Draws itself in when it appears. */
export function Squiggle({ className }: { className?: string }) {
  return (
    <svg
      className={cx('vg-squiggle', className)}
      viewBox="0 0 200 10"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2 6.5C30 2.5 52 8.5 84 5.2S140 2 164 5.6 192 6.8 198 4.2"
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </svg>
  );
}
