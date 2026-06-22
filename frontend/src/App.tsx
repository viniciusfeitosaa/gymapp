import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useEffect } from 'react';
import { AuthProvider } from './contexts/AuthContext';
import { applyNativeSafeAreas } from './lib/applyNativeSafeAreas';
import { isCapacitorApp } from './lib/capacitorApp';
import { initDeepLinkListener } from './lib/deepLink';
import LoginPage from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import RegisterPage from './pages/RegisterPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import TermsOfUsePage from './pages/TermsOfUsePage';
import PersonalDashboard from './pages/PersonalDashboard';
import StudentDashboard from './pages/StudentDashboard';
import StudentActivationPage from './pages/StudentActivationPage';
import VincularPage from './pages/VincularPage';
import ProtectedRoute from './components/ProtectedRoute';
import { HomeRoute } from './components/HomeRoute';
import { AuthNavigationHandler } from './components/AuthNavigationHandler';
import { NotificationRouter } from './components/NotificationRouter';

function App() {
  useEffect(() => {
    if (isCapacitorApp()) {
      applyNativeSafeAreas();
    }
    void initDeepLinkListener(() => {
      /* personal_id armazenado em sessionStorage */
    });
  }, []);

  return (
    <AuthProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthNavigationHandler />
        <NotificationRouter />
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/vincular" element={<VincularPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/privacidade" element={<PrivacyPolicyPage />} />
          <Route path="/termos" element={<TermsOfUsePage />} />

          <Route
            path="/student/ativacao"
            element={
              <ProtectedRoute userType="student" pendingStudentOnly>
                <StudentActivationPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/personal/*"
            element={
              <ProtectedRoute userType="personal">
                <PersonalDashboard />
              </ProtectedRoute>
            }
          />

          <Route
            path="/student/*"
            element={
              <ProtectedRoute userType="student" requireActiveStudent>
                <StudentDashboard />
              </ProtectedRoute>
            }
          />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
