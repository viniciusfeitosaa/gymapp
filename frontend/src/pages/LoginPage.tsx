import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { dashboardPathForUserType } from '../lib/authRedirect';
import { User, Lock, Sparkles, Eye, EyeOff } from 'lucide-react';
import { GymCodeIcon } from '../components/GymCodeIcon';
import { LanguagePicker } from '../components/LanguagePicker';
import {
  isFirebaseAuthConfigured,
  signInWithEmailPassword,
} from '../lib/firebaseAuth';
import { isStudentSocialLoginEnabled } from '../lib/studentAuthConfig';
import {
  consumeStudentSocialAuthError,
  shouldOpenStudentLoginFromUrl,
  shouldAttemptStudentSocialRedirectRecovery,
} from '../lib/studentSocialAuth';

export default function LoginPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const [userType, setUserType] = useState<'personal' | 'student' | null>(() =>
    shouldOpenStudentLoginFromUrl(window.location.search) ? 'student' : null
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [studentEmailLoading, setStudentEmailLoading] = useState(false);
  const studentSocialLoginEnabled = isStudentSocialLoginEnabled();

  const {
    login,
    loginStudentWithSso,
    isAuthenticated,
    userType: authUserType,
    activationStatus,
    loading: authLoading,
  } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (authLoading || !isAuthenticated || !authUserType) return;
    navigate(dashboardPathForUserType(authUserType, activationStatus), { replace: true });
  }, [authLoading, isAuthenticated, authUserType, activationStatus, navigate]);

  useEffect(() => {
    const query = searchParams.toString();
    if (shouldOpenStudentLoginFromUrl(query ? `?${query}` : window.location.search)) {
      setUserType('student');
    }
  }, [searchParams]);

  useEffect(() => {
    if ((location.state as { openStudentLogin?: boolean } | null)?.openStudentLogin) {
      setUserType('student');
    }
  }, [location.state]);

  useEffect(() => {
    if (!studentSocialLoginEnabled) return;
    const message = consumeStudentSocialAuthError();
    if (message) {
      setUserType('student');
      setError(message);
    }
  }, [studentSocialLoginEnabled]);

  const socialRedirectPending =
    studentSocialLoginEnabled && shouldAttemptStudentSocialRedirectRecovery();

  const handlePersonalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password, 'personal');
      navigate('/personal/home', { replace: true });
    } catch (err: unknown) {
      setError((err as { message?: string })?.message || t('errors.invalidCode'));
    } finally {
      setLoading(false);
    }
  };

  const handleStudentEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFirebaseAuthConfigured()) {
      setError(t('login.ssoNotConfigured'));
      return;
    }
    setError('');
    setStudentEmailLoading(true);
    try {
      const { idToken, provider } = await signInWithEmailPassword(email, password);
      const status = await loginStudentWithSso(idToken, provider);
      navigate(dashboardPathForUserType('student', status), { replace: true });
    } catch (err: unknown) {
      setError((err as { message?: string })?.message || t('login.emailAuthError'));
    } finally {
      setStudentEmailLoading(false);
    }
  };

  const loginCard = (content: React.ReactNode) => (
    <div className="glass-effect rounded-2xl md:rounded-3xl shadow-strong p-6 md:p-10 border border-white/10 relative">
      <div className="absolute top-4 right-4 z-30 md:top-6 md:right-6">
        <LanguagePicker />
      </div>
      {content}
    </div>
  );

  const loginShell = (children: React.ReactNode) => (
    <div className="min-h-screen w-full overflow-x-hidden bg-gradient-dark flex items-center justify-center p-3 md:p-4 relative">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-10 left-5 w-48 h-48 md:w-72 md:h-72 bg-primary-500/20 rounded-full blur-3xl" />
        <div className="absolute bottom-10 right-5 w-64 h-64 md:w-96 md:h-96 bg-accent-500/20 rounded-full blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 md:w-[600px] md:h-[600px] bg-primary-600/10 rounded-full blur-3xl" />
      </div>
      <div className="w-full max-w-md relative px-4">{children}</div>
    </div>
  );

  if (!userType && !socialRedirectPending) {
    return loginShell(
      loginCard(
        <>
          <div className="text-center mb-6 md:mb-10">
            <div className="inline-flex items-center justify-center w-14 h-14 md:w-20 md:h-20 bg-gradient-accent rounded-xl md:rounded-2xl mb-4 md:mb-6 shadow-medium">
              <GymCodeIcon size={40} className="text-white md:w-10 md:h-10" />
            </div>
            <h1 className="text-2xl md:text-4xl font-display font-bold text-white mb-2 md:mb-3">
              Gym<span className="bg-gradient-accent bg-clip-text text-transparent">Code</span>
            </h1>
            <p className="text-slate-300 text-sm md:text-lg">{t('login.tagline')}</p>
            <div className="flex items-center justify-center gap-2 mt-3 md:mt-4">
              <Sparkles className="w-3 h-3 md:w-4 md:h-4 text-accent-400" />
              <p className="text-slate-400 text-xs md:text-sm">{t('login.chooseProfile')}</p>
            </div>
          </div>

          <div className="space-y-3 md:space-y-4">
            <button
              onClick={() => setUserType('personal')}
              className="group w-full flex items-center justify-between px-4 py-3 md:px-8 md:py-5 bg-gradient-accent text-white rounded-xl hover:shadow-strong transform hover:-translate-y-1 transition-all duration-300 font-display font-semibold text-base md:text-lg relative overflow-hidden"
            >
              <div className="flex items-center gap-3 md:gap-4 relative z-10">
                <div className="w-10 h-10 md:w-12 md:h-12 bg-white/20 rounded-lg md:rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                  <User className="w-5 h-5 md:w-6 md:h-6" />
                </div>
                <div className="text-left">
                  <div className="text-sm md:text-base">{t('login.personalTrainer')}</div>
                  <div className="text-xs font-normal opacity-90 hidden sm:block">
                    {t('login.personalSubtitle')}
                  </div>
                </div>
              </div>
              <div className="text-xl md:text-2xl group-hover:translate-x-1 transition-transform">→</div>
            </button>

            <button
              onClick={() => setUserType('student')}
              className="group w-full flex items-center justify-between px-4 py-3 md:px-8 md:py-5 bg-dark-700/50 backdrop-blur-sm text-white rounded-xl hover:bg-dark-700 hover:shadow-medium transform hover:-translate-y-1 transition-all duration-300 font-display font-semibold text-base md:text-lg border border-dark-600"
            >
              <div className="flex items-center gap-3 md:gap-4">
                <div className="w-10 h-10 md:w-12 md:h-12 bg-white/10 rounded-lg md:rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                  <GymCodeIcon size={24} className="text-white" />
                </div>
                <div className="text-left">
                  <div className="text-sm md:text-base">{t('login.student')}</div>
                  <div className="text-xs font-normal opacity-75 hidden sm:block">
                    {t('login.studentSubtitle')}
                  </div>
                </div>
              </div>
              <div className="text-xl md:text-2xl group-hover:translate-x-1 transition-transform">→</div>
            </button>
          </div>
        </>
      )
    );
  }

  return loginShell(
    loginCard(
      <>
        <div className="text-center mb-6 md:mb-8">
          <div className="inline-flex items-center justify-center w-12 h-12 md:w-16 md:h-16 bg-gradient-accent rounded-xl md:rounded-2xl mb-4 md:mb-5 shadow-medium">
            <GymCodeIcon size={32} className="text-white" />
          </div>
          <h1 className="text-xl md:text-3xl font-display font-bold text-white mb-2">
            {userType === 'personal' ? t('login.personalArea') : t('login.studentArea')}
          </h1>
          <button
            type="button"
            onClick={() => setUserType(null)}
            className="text-xs md:text-sm text-accent-400 hover:text-accent-300 font-medium transition-colors inline-flex items-center gap-1"
          >
            ← {t('login.backToGymCode')}
          </button>
        </div>

        {error && (
          <div className="mb-4 px-3 py-2 md:px-4 md:py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs md:text-sm">
            {error}
          </div>
        )}

        {userType === 'personal' ? (
          <form onSubmit={handlePersonalSubmit} className="space-y-4 md:space-y-6">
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
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs md:text-sm font-semibold text-dark-200">
                  {t('login.password')}
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs text-accent-400 hover:text-accent-300 font-medium transition-colors"
                >
                  {t('login.forgotPassword')}
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 md:left-4 top-1/2 -translate-y-1/2 w-4 h-4 md:w-5 md:h-5 text-dark-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 md:pl-12 pr-10 md:pr-12 py-2.5 md:py-3.5 bg-dark-800/50 border-2 border-dark-700 rounded-xl focus:border-accent-500 focus:ring-4 focus:ring-accent-500/20 outline-none transition-all text-white placeholder:text-slate-500 text-sm md:text-base"
                  placeholder="••••••••"
                  required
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

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? t('login.signingIn') : t('login.signIn')}
            </button>

            <div className="text-center pt-2">
              <p className="text-xs md:text-sm text-slate-300">
                {t('login.noAccount')}{' '}
                <Link
                  to="/register"
                  className="text-accent-400 hover:text-accent-300 font-semibold transition-colors"
                >
                  {t('login.registerHere')}
                </Link>
              </p>
            </div>
          </form>
        ) : (
          <div className="space-y-4 md:space-y-5">
            <form onSubmit={handleStudentEmailSubmit} className="space-y-4 md:space-y-5">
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
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs md:text-sm font-semibold text-dark-200">
                    {t('login.password')}
                  </label>
                  <Link
                    to="/student/forgot-password"
                    className="text-xs text-accent-400 hover:text-accent-300 font-medium transition-colors"
                  >
                    {t('login.forgotPassword')}
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 md:left-4 top-1/2 -translate-y-1/2 w-4 h-4 md:w-5 md:h-5 text-dark-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 md:pl-12 pr-10 md:pr-12 py-2.5 md:py-3.5 bg-dark-800/50 border-2 border-dark-700 rounded-xl focus:border-accent-500 focus:ring-4 focus:ring-accent-500/20 outline-none transition-all text-white placeholder:text-slate-500 text-sm md:text-base"
                    placeholder="••••••••"
                    required
                    autoComplete="current-password"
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

              <button
                type="submit"
                disabled={studentEmailLoading}
                className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {studentEmailLoading ? t('login.signingIn') : t('login.signIn')}
              </button>

              <div className="text-center">
                <p className="text-xs md:text-sm text-slate-300">
                  {t('login.noAccount')}{' '}
                  <Link
                    to="/student/register"
                    className="text-accent-400 hover:text-accent-300 font-semibold transition-colors"
                  >
                    {t('login.registerHere')}
                  </Link>
                </p>
              </div>
            </form>
          </div>
        )}
      </>
    )
  );
}
