import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { GameListsProvider } from '../features/campaign/GameListsProvider';
import { MediaProvider } from '../features/media/MediaProvider';
import { DiceProvider } from '../features/dice/DiceProvider';
import { CombatProvider } from '../features/combat/CombatProvider';
import { CalendarProvider } from '../features/calendar/CalendarProvider';
import { HandoutProvider } from '../features/handouts/HandoutProvider';
import { MySheetRedirect, SheetPage } from '../features/sheet/SheetPage';
import { AuthProvider } from './auth/AuthProvider';
import { PresenceProvider } from './PresenceProvider';
import { RequireAuth, RequireGm } from './auth/guards';
import { HomePage } from './HomePage';
import { LoginPage } from './LoginPage';
import { NotFoundPage } from './NotFoundPage';
import { Shell } from './Shell';
import { ConfirmProvider, ToastProvider } from '../ui';

// Pages outside the sheet load on demand, so players don't download the GM's screens.
const ConfidantsPage = lazy(() =>
  import('../features/gm/ConfidantsPage').then((m) => ({ default: m.ConfidantsPage })),
);
const ActionsPage = lazy(() =>
  import('../features/gm/ActionsPage').then((m) => ({ default: m.ActionsPage })),
);
const MediaPage = lazy(() =>
  import('../features/media/MediaPage').then((m) => ({ default: m.MediaPage })),
);
const CombatPage = lazy(() =>
  import('../features/combat/CombatPage').then((m) => ({ default: m.CombatPage })),
);
const CompendiumPage = lazy(() =>
  import('../features/compendium/CompendiumPage').then((m) => ({ default: m.CompendiumPage })),
);
const CalendarPage = lazy(() =>
  import('../features/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage })),
);
const CodexPage = lazy(() =>
  import('../features/codex/CodexPage').then((m) => ({ default: m.CodexPage })),
);
const HandoutsPage = lazy(() =>
  import('../features/handouts/HandoutsPage').then((m) => ({ default: m.HandoutsPage })),
);
const BackupPage = lazy(() =>
  import('../features/gm/BackupPage').then((m) => ({ default: m.BackupPage })),
);
const HistoryPage = lazy(() =>
  import('../features/gm/HistoryPage').then((m) => ({ default: m.HistoryPage })),
);
const ListsPage = lazy(() =>
  import('../features/gm/ListsPage').then((m) => ({ default: m.ListsPage })),
);
const PlayersPage = lazy(() =>
  import('../features/gm/PlayersPage').then((m) => ({ default: m.PlayersPage })),
);
// Component gallery + motion lab: dev server and the redesign preview build only (VITE_DEV_UI=1).
const DevUiPage =
  import.meta.env.DEV || import.meta.env.VITE_DEV_UI === '1'
    ? lazy(() => import('../dev/DevUiPage').then((m) => ({ default: m.DevUiPage })))
    : null;
const ClassDescriptionPage = lazy(() =>
  import('../features/campaign/ClassDescriptionPage').then((m) => ({
    default: m.ClassDescriptionPage,
  })),
);
const AccountPage = lazy(() => import('./AccountPage').then((m) => ({ default: m.AccountPage })));

export function App() {
  return (
    <ConfirmProvider>
      <ToastProvider>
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
                          {DevUiPage && (
                            <Route
                              path="/dev/ui"
                              element={
                                <Suspense fallback={null}>
                                  <DevUiPage />
                                </Suspense>
                              }
                            />
                          )}
                          <Route element={<RequireAuth />}>
                            <Route element={<Shell />}>
                              <Route index element={<HomePage />} />
                              <Route path="ficha" element={<MySheetRedirect />} />
                              <Route path="ficha/:id/:tab?" element={<SheetPage />} />
                              <Route path="conta" element={<AccountPage />} />
                              <Route path="compendio" element={<CompendiumPage />} />
                              <Route path="calendario" element={<CalendarPage />} />
                              <Route path="npcs" element={<CodexPage />} />
                              <Route path="classes/:key" element={<ClassDescriptionPage />} />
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
      </ToastProvider>
    </ConfirmProvider>
  );
}
