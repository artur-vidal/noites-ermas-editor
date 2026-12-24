import { Suspense } from 'react';
import { lazyPage } from './recovery';
import { Route, Routes } from 'react-router';
import { GameListsProvider } from '../features/campaign/GameListsProvider';
import { MediaProvider } from '../features/media/MediaProvider';
import { DiceProvider } from '../features/dice/DiceProvider';
import { CombatProvider } from '../features/combat/CombatProvider';
import { CalendarProvider } from '../features/calendar/CalendarProvider';
import { PartyProvider } from '../features/gm/PartyProvider';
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
const ConfidantsPage = lazyPage(() =>
  import('../features/gm/ConfidantsPage').then((m) => ({ default: m.ConfidantsPage })),
);
const ActionsPage = lazyPage(() =>
  import('../features/gm/ActionsPage').then((m) => ({ default: m.ActionsPage })),
);
const MediaPage = lazyPage(() =>
  import('../features/media/MediaPage').then((m) => ({ default: m.MediaPage })),
);
const PointsPage = lazyPage(() =>
  import('../features/media/PointsPage').then((m) => ({ default: m.PointsPage })),
);
const CombatPage = lazyPage(() =>
  import('../features/combat/CombatPage').then((m) => ({ default: m.CombatPage })),
);
const CompendiumPage = lazyPage(() =>
  import('../features/compendium/CompendiumPage').then((m) => ({ default: m.CompendiumPage })),
);
const CalendarPage = lazyPage(() =>
  import('../features/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage })),
);
const CodexPage = lazyPage(() =>
  import('../features/codex/CodexPage').then((m) => ({ default: m.CodexPage })),
);
const HandoutsPage = lazyPage(() =>
  import('../features/handouts/HandoutsPage').then((m) => ({ default: m.HandoutsPage })),
);
const UsagePage = lazyPage(() =>
  import('../features/gm/UsagePage').then((m) => ({ default: m.UsagePage })),
);
const BackupPage = lazyPage(() =>
  import('../features/gm/BackupPage').then((m) => ({ default: m.BackupPage })),
);
const HistoryPage = lazyPage(() =>
  import('../features/gm/HistoryPage').then((m) => ({ default: m.HistoryPage })),
);
const ListsPage = lazyPage(() =>
  import('../features/gm/ListsPage').then((m) => ({ default: m.ListsPage })),
);
const NpcSheetsPage = lazyPage(() =>
  import('../features/npcSheets/NpcSheetsPage').then((m) => ({ default: m.NpcSheetsPage })),
);
const PlayersPage = lazyPage(() =>
  import('../features/gm/PlayersPage').then((m) => ({ default: m.PlayersPage })),
);
// Component gallery + motion lab: dev server and the redesign preview build only (VITE_DEV_UI=1).
const DevUiPage =
  import.meta.env.DEV || import.meta.env.VITE_DEV_UI === '1'
    ? lazyPage(() => import('../dev/DevUiPage').then((m) => ({ default: m.DevUiPage })))
    : null;
const ClassDescriptionPage = lazyPage(() =>
  import('../features/campaign/ClassDescriptionPage').then((m) => ({
    default: m.ClassDescriptionPage,
  })),
);
const AccountPage = lazyPage(() =>
  import('./AccountPage').then((m) => ({ default: m.AccountPage })),
);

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
                      <PartyProvider>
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
                                  <Route path="fichas-npc" element={<NpcSheetsPage />} />
                                  <Route path="fichas-npc/:id/:tab?" element={<SheetPage />} />
                                  <Route path="listas" element={<ListsPage />} />
                                  <Route path="acoes" element={<ActionsPage />} />
                                  <Route path="combate" element={<CombatPage />} />
                                  <Route path="handouts" element={<HandoutsPage />} />
                                  <Route path="midia" element={<MediaPage />} />
                                  <Route path="midia/pontos/:id" element={<PointsPage />} />
                                  <Route path="historico/:id" element={<HistoryPage />} />
                                  <Route path="backup" element={<BackupPage />} />
                                  <Route path="consumo" element={<UsagePage />} />
                                </Route>
                                <Route path="*" element={<NotFoundPage />} />
                              </Route>
                            </Route>
                          </Routes>
                        </HandoutProvider>
                      </PartyProvider>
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
