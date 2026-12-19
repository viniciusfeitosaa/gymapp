import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { App } from '@capacitor/app';
import { useAuth } from '../contexts/AuthContext';
import { GymCodeIcon } from '../components/GymCodeIcon';
import { LanguagePicker } from '../components/LanguagePicker';
import { readPendingPersonalId, clearPendingPersonalId } from '../lib/deepLink';
import { isCapacitorApp } from '../lib/capacitorApp';

const BIND_LOCKOUT_KEY = 'studentBindBlockedUntil';
const BIND_LOCKOUT_MS = 5 * 60 * 1000;
const MAX_BIND_ATTEMPTS = 2;

export default function StudentActivationPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { bindStudent, abandonPendingActivation, activationStatus, user } = useAuth();
  const [accessCode, setAccessCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [blockedUntil, setBlockedUntil] = useState<number | null>(null);
  const [transferPending, setTransferPending] = useState(false);
  const personalId = readPendingPersonalId();

  const lockoutMessage = t('errors.tooManyAttempts');
  const isBlocked = blockedUntil !== null && Date.now() < blockedUntil;

  const handleAbandonActivation = useCallback(async () => {
    if (leaving) return;
    setLeaving(true);
    setError('');
    try {
      clearPendingPersonalId();
      sessionStorage.removeItem(BIND_LOCKOUT_KEY);
      await abandonPendingActivation();
      navigate('/login?tipo=aluno', { replace: true });
    } catch {
      setError(t('activation.abandonError'));
    } finally {
      setLeaving(false);
    }
  }, [abandonPendingActivation, leaving, navigate, t]);

  useEffect(() => {
    if (activationStatus === 'ACTIVE') {
      navigate('/student/dashboard', { replace: true });
    }
  }, [activationStatus, navigate]);

  useEffect(() => {
    const stored = sessionStorage.getItem(BIND_LOCKOUT_KEY);
    if (!stored) return;
    const until = Number(stored);
    if (until > Date.now()) {
      setBlockedUntil(until);
      setError(lockoutMessage);
    } else {
      sessionStorage.removeItem(BIND_LOCKOUT_KEY);
    }
  }, [lockoutMessage]);

  useEffect(() => {
    if (!isCapacitorApp()) return;
    let listener: { remove: () => Promise<void> } | undefined;
    void App.addListener('backButton', () => {
      void handleAbandonActivation();
    }).then((handle) => {
      listener = handle;
    });
    return () => {
      void listener?.remove();
    };
  }, [handleAbandonActivation]);

  const submitBind = async (confirmTransfer = false) => {
    setError('');
    setLoading(true);
    try {
      await bindStudent(accessCode, {
        personalId: personalId ?? undefined,
        confirmTransfer,
      });
      clearPendingPersonalId();
      setFailedAttempts(0);
      setBlockedUntil(null);
      sessionStorage.removeItem(BIND_LOCKOUT_KEY);
      setTransferPending(false);
      navigate('/student/dashboard', { replace: true });
    } catch (err: unknown) {
      const e = err as Error & { code?: string };
      if (e.code === 'TRANSFER_REQUIRED') {
        setTransferPending(true);
        setError(e.message);
        setLoading(false);
        return;
      }
      setTransferPending(false);
      const message = e.message || t('errors.invalidCode');
      setError(message);
      const next = failedAttempts + 1;
      setFailedAttempts(next);
      if (next >= MAX_BIND_ATTEMPTS) {
        const until = Date.now() + BIND_LOCKOUT_MS;
        setBlockedUntil(until);
        sessionStorage.setItem(BIND_LOCKOUT_KEY, String(until));
        setError(lockoutMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isBlocked) {
      setError(lockoutMessage);
      return;
    }
    void submitBind(transferPending);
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
            <div className="inline-flex items-center justify-center w-12 h-12 md:w-16 md:h-16 bg-gradient-accent rounded-xl md:rounded-2xl mb-4 shadow-medium">
              <GymCodeIcon size={32} className="text-white" />
            </div>
            <h1 className="text-xl md:text-3xl font-display font-bold text-white mb-2">
              {t('activation.title')}
            </h1>
            <p className="text-sm text-slate-400">{t('activation.subtitle')}</p>
            <p className="text-xs text-slate-500 mt-3 leading-relaxed px-1">{t('activation.noCodeHint')}</p>
            {user?.personalTrainer?.name && (
              <p className="text-sm text-accent-400 mt-2 font-medium">{user.personalTrainer.name}</p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6">
            {error && !isBlocked && (
              <div className="px-3 py-2 md:px-4 md:py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs md:text-sm">
                {error}
              </div>
            )}

            {isBlocked ? (
              <div className="rounded-xl border-2 border-amber-500/40 bg-amber-500/10 p-4 text-center space-y-3">
                <p className="text-sm font-semibold text-amber-400">{t('login.blockedTitle')}</p>
                <p className="text-xs text-amber-200/90">{lockoutMessage}</p>
              </div>
            ) : (
              <div>
                <label className="block text-xs md:text-sm font-semibold text-dark-200 mb-2 text-center">
                  {t('login.accessCode')}
                </label>
                <input
                  type="text"
                  value={accessCode}
                  onChange={(e) =>
                    setAccessCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))
                  }
                  className="w-full px-3 md:px-4 py-3 md:py-4 bg-dark-800/50 border-2 border-dark-700 rounded-xl focus:border-accent-500 focus:ring-4 focus:ring-accent-500/20 outline-none text-center text-2xl md:text-3xl font-bold tracking-[0.2em] text-white"
                  placeholder="A1234"
                  maxLength={5}
                  required
                  autoFocus
                />
                <p className="text-xs text-slate-400 text-center mt-2">{t('login.accessCodeHint')}</p>
              </div>
            )}

            {transferPending && !isBlocked && (
              <button
                type="button"
                onClick={() => void submitBind(true)}
                disabled={loading || leaving}
                className="w-full py-2.5 text-sm text-amber-300 border border-amber-500/40 rounded-xl hover:bg-amber-500/10 transition-colors"
              >
                {t('activation.confirmTransfer')}
              </button>
            )}

            {!isBlocked && (
              <button
                type="submit"
                disabled={loading || leaving}
                className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? t('activation.linking') : t('activation.linkAccount')}
              </button>
            )}

            <button
              type="button"
              disabled={loading || leaving}
              onClick={() => void handleAbandonActivation()}
              className="w-full py-2.5 text-sm font-medium text-slate-200 border border-dark-600 rounded-xl hover:bg-dark-800/50 transition-colors disabled:opacity-50"
            >
              {leaving ? t('activation.leaving') : t('activation.noCodeBackToLogin')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
