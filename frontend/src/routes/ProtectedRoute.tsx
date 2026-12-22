import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { Role } from '../types';

const HOME_BY_ROLE: Record<Role, string> = {
  admin: '/admin',
  supervisor: '/supervisor',
  worker: '/worker',
};

export default function ProtectedRoute({ role }: { role: Role }) {
  const { user, isLoading } = useAuth();

  // While restoring a session from a stored token on page load, avoid
  // bouncing straight to /login — wait for the /auth/me check to resolve.
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-ink-400">
        Loading your session…
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  return <Outlet />;
}
