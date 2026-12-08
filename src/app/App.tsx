import { Route, Routes } from 'react-router';
import { ConfidantsPage } from '../features/gm/ConfidantsPage';
import { PlayersPage } from '../features/gm/PlayersPage';
import { MySheetRedirect, SheetPage } from '../features/sheet/SheetPage';
import { AccountPage } from './AccountPage';
import { AuthProvider } from './auth/AuthProvider';
import { RequireAuth, RequireGm } from './auth/guards';
import { HomePage } from './HomePage';
import { LoginPage } from './LoginPage';
import { NotFoundPage } from './NotFoundPage';
import { Shell } from './Shell';

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/entrar" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<Shell />}>
            <Route index element={<HomePage />} />
            <Route path="ficha" element={<MySheetRedirect />} />
            <Route path="ficha/:id/:tab?" element={<SheetPage />} />
            <Route path="conta" element={<AccountPage />} />
            <Route path="mestre" element={<RequireGm />}>
              <Route path="jogadores" element={<PlayersPage />} />
              <Route path="confidentes" element={<ConfidantsPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </AuthProvider>
  );
}
