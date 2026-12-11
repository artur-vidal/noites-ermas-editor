import { Link } from 'react-router';
import { Icon } from '../../ui';
import { periodLabel, shortDate } from './calendar';
import { useCalendar } from './calendarContext';
import './calendar.css';

/** Sidebar: the in-game day and period, for everyone. Collapsed, only the icon (with a title). */
export function CalendarBadge({ compact = false }: { compact?: boolean }) {
  const { state } = useCalendar();
  if (!state?.hoje) return null;
  const text = `${shortDate(state.hoje)} · ${periodLabel(state.periodo)}`;
  return (
    <Link
      to="/calendario"
      className={`cal-badge ${compact ? 'is-compact' : ''}`}
      aria-label="Dia no jogo"
      title={compact ? text : undefined}
    >
      <Icon name="calendar" size={16} />
      {!compact && <span>{text}</span>}
    </Link>
  );
}
