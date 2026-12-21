import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { Role } from '../types';

const HOME_BY_ROLE: Record<Role, string> = {
  admin: '/admin',
  supervisor: '/supervisor',
  worker: '/worker',
};

export default function ProtectedRoute({ role }: { role: Role }) {
  const { user } = useAuth();

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  return <Outlet />;
}
