import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { AuthProvider } from './contexts/AuthContext';
import { applyNativeSafeAreas } from './lib/applyNativeSafeAreas';
import { isCapacitorApp } from './lib/capacitorApp';
import { DeepLinkHandler } from './components/DeepLinkHandler';
import LoginPage from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import StudentForgotPasswordPage from './pages/StudentForgotPasswordPage';
import StudentResetPasswordPage from './pages/StudentResetPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import TermsOfUsePage from './pages/TermsOfUsePage';
import ProtectedRoute from './components/ProtectedRoute';
import { HomeRoute } from './components/HomeRoute';
import { AuthNavigationHandler } from './components/AuthNavigationHandler';
import { NotificationRouter } from './components/NotificationRouter';
import { StudentSocialRedirectHandler } from './components/StudentSocialRedirectHandler';
import { isStudentSocialLoginEnabled } from './lib/studentAuthConfig';

const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const StudentRegisterPage = lazy(() => import('./pages/StudentRegisterPage'));
const StudentActivationPage = lazy(() => import('./pages/StudentActivationPage'));
const VincularPage = lazy(() => import('./pages/VincularPage'));
const PersonalDashboard = lazy(() => import('./pages/PersonalDashboard'));
const StudentDashboard = lazy(() => import('./pages/StudentDashboard'));

function RouteLoading() {
  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-dark-950">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent-400" />
    </div>
  );
}

function LazyPage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteLoading />}>{children}</Suspense>;
}

function App() {
  useEffect(() => {
    if (isCapacitorApp()) {
      applyNativeSafeAreas();
    }
  }, []);

  return (
    <AuthProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DeepLinkHandler />
        <AuthNavigationHandler />
        {isStudentSocialLoginEnabled() && <StudentSocialRedirectHandler />}
        <NotificationRouter />
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/vincular" element={<LazyPage><VincularPage /></LazyPage>} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/student/forgot-password" element={<StudentForgotPasswordPage />} />
          <Route path="/student/reset-password" element={<StudentResetPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/register" element={<LazyPage><RegisterPage /></LazyPage>} />
          <Route path="/student/register" element={<LazyPage><StudentRegisterPage /></LazyPage>} />
          <Route path="/privacidade" element={<PrivacyPolicyPage />} />
          <Route path="/termos" element={<TermsOfUsePage />} />

          <Route
            path="/student/ativacao"
            element={
              <LazyPage>
                <ProtectedRoute userType="student" pendingStudentOnly>
                  <StudentActivationPage />
                </ProtectedRoute>
              </LazyPage>
            }
          />

          <Route
            path="/personal/*"
            element={
              <LazyPage>
                <ProtectedRoute userType="personal">
                  <PersonalDashboard />
                </ProtectedRoute>
              </LazyPage>
            }
          />

          <Route
            path="/student/*"
            element={
              <LazyPage>
                <ProtectedRoute userType="student" requireActiveStudent>
                  <StudentDashboard />
                </ProtectedRoute>
              </LazyPage>
            }
          />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
