import { useState } from 'react';
import { elementIconUrl, type ElementIconKey } from './elements';

/**
 * Element badge image with its name as alt text. Falls back to the plain name when there's no
 * icon for it or the image can't load (e.g. assets not uploaded yet).
 */
export function ElementIcon({
  icon,
  label,
  showLabel = false,
  className = '',
}: {
  icon: ElementIconKey | undefined;
  label: string;
  /** Also print the name next to the icon. */
  showLabel?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = icon ? elementIconUrl(icon) : null;

  if (!url || failed) return <span className={`el-text ${className}`}>{label}</span>;
  return (
    <span className={`el ${className}`} title={label}>
      <img
        src={url}
        alt={showLabel ? '' : label}
        className="el-img"
        loading="lazy"
        onError={() => setFailed(true)}
      />
      {showLabel && <span className="el-label">{label}</span>}
    </span>
  );
}
