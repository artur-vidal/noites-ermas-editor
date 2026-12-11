import { useState } from 'react';
import { socialIconUrl } from './elements';
import type { SocialSkill } from './schema';

/**
 * Social skill badge with its name as alt text. Falls back to the plain name when the image
 * can't load (e.g. assets not uploaded yet). Same pattern as ElementIcon.
 */
export function SocialIcon({
  skill,
  label,
  size = 24,
  className = '',
}: {
  skill: SocialSkill;
  label: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = socialIconUrl(skill);

  if (!url || failed) return <span className={`social-icon-text ${className}`}>{label}</span>;
  return (
    <img
      src={url}
      alt={label}
      title={label}
      className={`social-icon ${className}`}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
