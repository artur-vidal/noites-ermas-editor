import { Route, Routes } from 'react-router';
import { GameListsProvider } from '../features/campaign/GameListsProvider';
import { ConfidantsPage } from '../features/gm/ConfidantsPage';
import { ActionsPage } from '../features/gm/ActionsPage';
import { MediaPage } from '../features/media/MediaPage';
import { MediaProvider } from '../features/media/MediaProvider';
import { DiceProvider } from '../features/dice/DiceProvider';
import { CombatProvider } from '../features/combat/CombatProvider';
import { CombatPage } from '../features/combat/CombatPage';
import { CompendiumPage } from '../features/compendium/CompendiumPage';
import { CalendarProvider } from '../features/calendar/CalendarProvider';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { CodexPage } from '../features/codex/CodexPage';
import { HandoutProvider } from '../features/handouts/HandoutProvider';
import { HandoutsPage } from '../features/handouts/HandoutsPage';
import { BackupPage } from '../features/gm/BackupPage';
import { HistoryPage } from '../features/gm/HistoryPage';
import { ListsPage } from '../features/gm/ListsPage';
import { PlayersPage } from '../features/gm/PlayersPage';
import { MySheetRedirect, SheetPage } from '../features/sheet/SheetPage';
import { AccountPage } from './AccountPage';
import { AuthProvider } from './auth/AuthProvider';
import { PresenceProvider } from './PresenceProvider';
import { RequireAuth, RequireGm } from './auth/guards';
import { HomePage } from './HomePage';
import { LoginPage } from './LoginPage';
import { NotFoundPage } from './NotFoundPage';
import { Shell } from './Shell';

export function App() {
  return (
    <AuthProvider>
      <GameListsProvider>
        <PresenceProvider>
          <MediaProvider>
            <DiceProvider>
              <CombatProvider>
                <CalendarProvider>
                  <HandoutProvider>
                    <Routes>
                      <Route path="/entrar" element={<LoginPage />} />
                      <Route element={<RequireAuth />}>
                        <Route element={<Shell />}>
                          <Route index element={<HomePage />} />
                          <Route path="ficha" element={<MySheetRedirect />} />
                          <Route path="ficha/:id/:tab?" element={<SheetPage />} />
                          <Route path="conta" element={<AccountPage />} />
                          <Route path="compendio" element={<CompendiumPage />} />
                          <Route path="calendario" element={<CalendarPage />} />
                          <Route path="npcs" element={<CodexPage />} />
                          <Route path="mestre" element={<RequireGm />}>
                            <Route path="jogadores" element={<PlayersPage />} />
                            <Route path="confidentes" element={<ConfidantsPage />} />
                            <Route path="listas" element={<ListsPage />} />
                            <Route path="acoes" element={<ActionsPage />} />
                            <Route path="combate" element={<CombatPage />} />
                            <Route path="handouts" element={<HandoutsPage />} />
                            <Route path="midia" element={<MediaPage />} />
                            <Route path="historico/:id" element={<HistoryPage />} />
                            <Route path="backup" element={<BackupPage />} />
                          </Route>
                          <Route path="*" element={<NotFoundPage />} />
                        </Route>
                      </Route>
                    </Routes>
                  </HandoutProvider>
                </CalendarProvider>
              </CombatProvider>
            </DiceProvider>
          </MediaProvider>
        </PresenceProvider>
      </GameListsProvider>
    </AuthProvider>
  );
}
