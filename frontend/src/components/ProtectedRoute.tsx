import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { UserType } from '../types';
import { readStoredSession } from '../lib/authSession';

interface ProtectedRouteProps {
  children: React.ReactNode;
  userType: UserType;
  /** Apenas alunos com vínculo ACTIVE (treinos, perfil completo). */
  requireActiveStudent?: boolean;
  /** Apenas alunos PENDING (tela de ativação). */
  pendingStudentOnly?: boolean;
}

export default function ProtectedRoute({
  children,
  userType,
  requireActiveStudent = false,
  pendingStudentOnly = false,
}: ProtectedRouteProps) {
  const { user, userType: currentUserType, activationStatus, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600" />
      </div>
    );
  }

  const stored = readStoredSession();
  const hasToken = Boolean(localStorage.getItem('token') ?? stored.token);
  const effectiveType = (currentUserType ?? stored.userType) as UserType | null;
  const effectiveActivation =
    activationStatus ??
    (localStorage.getItem('activationStatus') as 'PENDING' | 'ACTIVE' | null);
  const effectiveUser = user ?? (stored.user as typeof user);

  if (!hasToken || effectiveType !== userType) {
    const loginPath =
      userType === 'student' || effectiveType === 'student' ? '/login?tipo=aluno' : '/login';
    return <Navigate to={loginPath} replace state={{ from: location.pathname }} />;
  }

  if (userType === 'student') {
    if (pendingStudentOnly) {
      if (effectiveActivation === 'ACTIVE') {
        return <Navigate to="/student/dashboard" replace />;
      }
      if (effectiveActivation !== 'PENDING') {
        return <Navigate to="/login?tipo=aluno" replace />;
      }
      return <>{children}</>;
    }

    if (requireActiveStudent || !pendingStudentOnly) {
      if (effectiveActivation === 'PENDING') {
        return <Navigate to="/student/ativacao" replace />;
      }
      if (!effectiveUser) {
        return <Navigate to="/student/ativacao" replace />;
      }
    }
  } else if (!effectiveUser) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
