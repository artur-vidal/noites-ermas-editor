/** A die drawn as its shape (like Google's roller), with a number on it. */

const SHAPES: Record<number, string> = {
  4: '50,6 95,88 5,88',
  6: '12,12 88,12 88,88 12,88',
  8: '50,3 95,50 50,97 5,50',
  10: '50,3 95,40 78,92 22,92 5,40',
  12: '50,3 96,36 79,92 21,92 4,36',
  20: '50,2 93,26 93,74 50,98 7,74 7,26',
};

export function DieShape({ sides }: { sides: number }) {
  const points = SHAPES[sides];
  return (
    <svg viewBox="0 0 100 100" className="die-shape" aria-hidden>
      {points ? (
        <polygon points={points} strokeLinejoin="round" />
      ) : (
        <circle cx="50" cy="50" r="45" />
      )}
      {sides === 100 && <circle cx="50" cy="50" r="33" className="die-inner" />}
    </svg>
  );
}

export function DieFace({
  sides,
  value,
  negative = false,
  tag = '',
  tumbling = false,
  size = 'md',
  title,
}: {
  sides: number;
  value: number | null;
  negative?: boolean;
  tag?: string;
  tumbling?: boolean;
  size?: 'sm' | 'md' | 'lg';
  title?: string;
}) {
  const label = value === null ? `d${sides}` : value;
  return (
    <span
      className={[
        'die',
        `die-${size}`,
        negative ? 'is-negative' : '',
        tag ? `tag-${tag}` : '',
        tumbling ? 'is-tumbling' : '',
        sides === 4 ? 'is-d4' : '',
      ].join(' ')}
      title={title ?? `d${sides}${value !== null ? `: ${value}` : ''}`}
    >
      <DieShape sides={sides} />
      <span className="die-value">
        {negative && value !== null ? '−' : ''}
        {label}
      </span>
    </span>
  );
}
