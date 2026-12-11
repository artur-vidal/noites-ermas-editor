import { Loading as UiLoading } from '../../ui';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './context';

function Loading() {
  return <UiLoading variant="screen" />;
}

/** Renders child routes only for logged-in users; otherwise sends them to /entrar. */
export function RequireAuth() {
  const { loading, session } = useAuth();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!session) return <Navigate to="/entrar" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Renders child routes only for the GM. The database enforces this too (RLS). */
export function RequireGm() {
  const { loading, profile } = useAuth();
  if (loading) return <Loading />;
  if (profile?.role !== 'gm') return <Navigate to="/" replace />;
  return <Outlet />;
}
