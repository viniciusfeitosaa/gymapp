import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { User, Lock, Eye, EyeOff } from 'lucide-react';
import { GymCodeIcon } from '../components/GymCodeIcon';
import { LanguagePicker } from '../components/LanguagePicker';
import { useAuth } from '../contexts/AuthContext';
import { dashboardPathForUserType } from '../lib/authRedirect';
import {
  isFirebaseAuthConfigured,
  registerStudentWithEmailPassword,
  signInWithEmailPassword,
} from '../lib/firebaseAuth';

export default function StudentRegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { loginStudentWithSso } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isFirebaseAuthConfigured()) {
      setError(t('login.ssoNotConfigured'));
      return;
    }

    if (password !== confirmPassword) {
      setError(t('studentRegister.passwordMismatch'));
      return;
    }

    if (password.length < 6) {
      setError(t('studentRegister.passwordTooShort'));
      return;
    }

    setLoading(true);
    try {
      const { idToken, provider } = await registerStudentWithEmailPassword(email, password);
      const status = await loginStudentWithSso(idToken, provider);
      navigate(dashboardPathForUserType('student', status), { replace: true });
    } catch (err: unknown) {
      const authErr = err as Error & { code?: string };
      if (authErr.code === 'auth/email-already-in-use') {
        try {
          const { idToken, provider } = await signInWithEmailPassword(email, password);
          const status = await loginStudentWithSso(idToken, provider);
          navigate(dashboardPathForUserType('student', status), { replace: true });
          return;
        } catch {
          setError(t('studentRegister.existingAccountLogin'));
          return;
        }
      }
      setError(authErr.message || t('studentRegister.errorDefault'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-gradient-dark flex items-center justify-center p-3 md:p-4 relative">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-10 left-5 w-48 h-48 md:w-72 md:h-72 bg-primary-500/20 rounded-full blur-3xl" />
        <div className="absolute bottom-10 right-5 w-64 h-64 md:w-96 md:h-96 bg-accent-500/20 rounded-full blur-3xl" />
      </div>

      <div className="w-full max-w-md relative px-4">
        <div className="glass-effect rounded-2xl md:rounded-3xl shadow-strong p-6 md:p-10 border border-white/10 relative">
          <div className="absolute top-4 right-4 z-30 md:top-6 md:right-6">
            <LanguagePicker />
          </div>

          <div className="text-center mb-6 md:mb-8">
            <div className="inline-flex items-center justify-center w-12 h-12 md:w-16 md:h-16 bg-gradient-accent rounded-xl md:rounded-2xl mb-4 md:mb-5 shadow-medium">
              <GymCodeIcon size={32} className="text-white" />
            </div>
            <h1 className="text-xl md:text-3xl font-display font-bold text-white mb-2">
              {t('studentRegister.title')}
            </h1>
            <p className="text-xs md:text-sm text-slate-400">{t('studentRegister.subtitle')}</p>
          </div>

          {error && (
            <div className="mb-4 px-3 py-2 md:px-4 md:py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs md:text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 md:space-y-5">
            <div>
              <label className="block text-xs md:text-sm font-semibold text-dark-200 mb-2">
                {t('login.email')}
              </label>
              <div className="relative">
                <User className="absolute left-3 md:left-4 top-1/2 -translate-y-1/2 w-4 h-4 md:w-5 md:h-5 text-dark-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 md:pl-12 pr-3 md:pr-4 py-2.5 md:py-3.5 bg-dark-800/50 border-2 border-dark-700 rounded-xl focus:border-accent-500 focus:ring-4 focus:ring-accent-500/20 outline-none transition-all text-white placeholder:text-slate-500 text-sm md:text-base"
                  placeholder={t('login.emailPlaceholder')}
                  required
                  autoComplete="email"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs md:text-sm font-semibold text-dark-200 mb-2">
                {t('login.password')}
              </label>
              <div className="relative">
                <Lock className="absolute left-3 md:left-4 top-1/2 -translate-y-1/2 w-4 h-4 md:w-5 md:h-5 text-dark-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 md:pl-12 pr-10 md:pr-12 py-2.5 md:py-3.5 bg-dark-800/50 border-2 border-dark-700 rounded-xl focus:border-accent-500 focus:ring-4 focus:ring-accent-500/20 outline-none transition-all text-white placeholder:text-slate-500 text-sm md:text-base"
                  placeholder="••••••••"
                  required
                  minLength={6}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 md:right-4 top-1/2 -translate-y-1/2 text-dark-400 hover:text-slate-300 transition-colors"
                  aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4 md:w-5 md:h-5" />
                  ) : (
                    <Eye className="w-4 h-4 md:w-5 md:h-5" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs md:text-sm font-semibold text-dark-200 mb-2">
                {t('studentRegister.confirmPassword')}
              </label>
              <div className="relative">
                <Lock className="absolute left-3 md:left-4 top-1/2 -translate-y-1/2 w-4 h-4 md:w-5 md:h-5 text-dark-400" />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-10 md:pl-12 pr-10 md:pr-12 py-2.5 md:py-3.5 bg-dark-800/50 border-2 border-dark-700 rounded-xl focus:border-accent-500 focus:ring-4 focus:ring-accent-500/20 outline-none transition-all text-white placeholder:text-slate-500 text-sm md:text-base"
                  placeholder="••••••••"
                  required
                  minLength={6}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  className="absolute right-3 md:right-4 top-1/2 -translate-y-1/2 text-dark-400 hover:text-slate-300 transition-colors"
                  aria-label={showConfirmPassword ? t('login.hidePassword') : t('login.showPassword')}
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4 md:w-5 md:h-5" />
                  ) : (
                    <Eye className="w-4 h-4 md:w-5 md:h-5" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? t('studentRegister.creating') : t('studentRegister.createAccount')}
            </button>
          </form>

          <p className="text-xs text-slate-500 text-center mt-4">{t('login.studentBindAfterSso')}</p>

          <div className="text-center pt-4">
            <p className="text-xs md:text-sm text-slate-300">
              {t('studentRegister.alreadyHaveAccount')}{' '}
              <Link
                to="/login?tipo=aluno"
                className="text-accent-400 hover:text-accent-300 font-semibold transition-colors"
              >
                {t('login.signIn')}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
