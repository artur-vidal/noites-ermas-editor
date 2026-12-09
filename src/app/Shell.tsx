import { Suspense, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from './auth/context';
import { useDice } from '../features/dice/diceContext';
import { CombatBanner } from '../features/combat/CombatBanner';
import { CalendarBadge } from '../features/calendar/CalendarBadge';
import { SidebarSlotContext } from './sidebarSlot';
import './shell.css';

export function Shell() {
  const { profile, signOut } = useAuth();
  const isGm = profile?.role === 'gm';
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const dice = useDice();

  return (
    <SidebarSlotContext.Provider value={slot}>
      <div className="shell">
        <aside className="shell-side">
          <div className="brand">
            <span className="brand-name">Vagalumes</span>
            <span className="brand-sub">Grimório do Coração</span>
            <CalendarBadge />
          </div>

          <nav className="nav-list" aria-label="Principal">
            <NavLink to="/" end className="nav">
              {isGm ? 'Grupo' : 'Início'}
            </NavLink>
            {!isGm && (
              <NavLink to="/ficha" className="nav">
                Minha ficha
              </NavLink>
            )}
            <NavLink to="/calendario" className="nav">
              📅 Calendário
            </NavLink>
            <NavLink to="/npcs" className="nav">
              📇 NPCs
            </NavLink>
            <NavLink to="/compendio" className="nav">
              📖 Compêndio
            </NavLink>
            <button
              type="button"
              className={`nav dice-open-btn ${dice.open ? 'active' : ''}`}
              aria-expanded={dice.open}
              onClick={() => dice.setOpen(!dice.open)}
            >
              🎲 Dados
            </button>
            {isGm && (
              <>
                <span className="nav-section">Mestre</span>
                <NavLink to="/mestre/jogadores" className="nav">
                  Jogadores
                </NavLink>
                <NavLink to="/mestre/confidentes" className="nav">
                  Confidentes
                </NavLink>
                <NavLink to="/mestre/combate" className="nav">
                  Rastreador de combate
                </NavLink>
                <NavLink to="/mestre/handouts" className="nav">
                  Handouts
                </NavLink>
                <NavLink to="/mestre/acoes" className="nav">
                  Ações
                </NavLink>
                <NavLink to="/mestre/midia" className="nav">
                  Mídia
                </NavLink>
                <NavLink to="/mestre/listas" className="nav">
                  Listas
                </NavLink>
                <NavLink to="/mestre/backup" className="nav">
                  Backup
                </NavLink>
              </>
            )}
          </nav>

          {/* Pages (e.g. the sheet) render their own sidebar content here. */}
          <div ref={setSlot} className="shell-slot" />

          <div className="shell-user">
            <NavLink to="/conta" className="nav">
              Minha conta
            </NavLink>
            <button className="btn-ghost" onClick={() => void signOut()}>
              Sair
            </button>
          </div>
        </aside>
        <main className="shell-main">
          <CombatBanner />
          <Suspense fallback={<p className="hint">Carregando…</p>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </SidebarSlotContext.Provider>
  );
}
