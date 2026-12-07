import { Outlet } from 'react-router';
import './shell.css';

export function Shell() {
  return (
    <div className="shell">
      <aside className="shell-side">
        <div className="brand">
          <span className="brand-name">Vagalumes</span>
          <span className="brand-sub">Grimório do Coração</span>
        </div>
      </aside>
      <main className="shell-main">
        <Outlet />
      </main>
    </div>
  );
}
