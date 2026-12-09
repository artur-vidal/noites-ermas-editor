import { Link } from 'react-router';
import { periodLabel, shortDate } from './calendar';
import { useCalendar } from './calendarContext';
import './calendar.css';

/** Sidebar: the in-game day and period, for everyone. */
export function CalendarBadge() {
  const { state } = useCalendar();
  if (!state?.hoje) return null;
  return (
    <Link to="/calendario" className="cal-badge" aria-label="Dia no jogo">
      📅 {shortDate(state.hoje)} · {periodLabel(state.periodo)}
    </Link>
  );
}
