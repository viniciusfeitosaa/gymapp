import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Capacitor } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { useAuth } from '../contexts/AuthContext';
import { dashboardPathForUserType } from '../lib/authRedirect';
import { isFirebaseAuthConfigured } from '../lib/firebaseAuth';
import { resolvePendingStudentSocialAuth } from '../lib/resolvePendingStudentSocialAuth';
import {
  clearStudentSocialRedirectPending,
  hasGymAppSessionToken,
  readStudentSocialRedirectPending,
  shouldAttemptStudentSocialRedirectRecovery,
  stashStudentSocialAuthError,
} from '../lib/studentSocialAuth';

type RecoveryOutcome = 'done' | 'none' | 'error';

let recoveryPromise: Promise<RecoveryOutcome> | null = null;

export function resetStudentSocialRecovery(): void {
  recoveryPromise = null;
}

function shouldRunStudentSocialRecovery(): boolean {
  if (shouldAttemptStudentSocialRedirectRecovery()) return true;
  if (Capacitor.isNativePlatform()) {
    return Capacitor.getPlatform() === 'android';
  }
  return false;
}

/** Conclui login social do aluno após OAuth (web redirect ou app nativo recarregado). */
export function StudentSocialRedirectHandler() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { loginStudentWithSso, loading: authLoading, isAuthenticated, userType } = useAuth();
  const mountedRef = useRef(true);
  const [processing, setProcessing] = useState(false);
  const [recoveryTick, setRecoveryTick] = useState(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let listener: PluginListenerHandle | undefined;
    void (async () => {
      const { App } = await import('@capacitor/app');
      listener = await App.addListener('resume', () => {
        if (!shouldAttemptStudentSocialRedirectRecovery()) return;
        resetStudentSocialRecovery();
        setRecoveryTick((tick) => tick + 1);
      });
    })();

    return () => {
      void listener?.remove();
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (hasGymAppSessionToken() && isAuthenticated && userType === 'student') return;
    if (!shouldRunStudentSocialRecovery()) return;
    if (!Capacitor.isNativePlatform() && !isFirebaseAuthConfigured()) return;

    if (!recoveryPromise) {
      setProcessing(true);
      recoveryPromise = (async (): Promise<RecoveryOutcome> => {
        try {
          const pending = await resolvePendingStudentSocialAuth();
        if (!pending) {
          if (shouldAttemptStudentSocialRedirectRecovery()) {
            const provider = readStudentSocialRedirectPending() ?? 'google';
            clearStudentSocialRedirectPending();
            const label = provider === 'apple' ? 'Apple' : 'Google';
            stashStudentSocialAuthError(
              `O login com ${label} não foi concluído no app. Tente novamente ou use e-mail e senha.`
            );
            navigate('/login?tipo=aluno', { replace: true });
            return 'error';
          }
          return 'none';
        }

          const status = await loginStudentWithSso(pending.idToken, pending.provider);
          clearStudentSocialRedirectPending();
          navigate(dashboardPathForUserType('student', status), { replace: true });
          return 'done';
        } catch (err: unknown) {
          clearStudentSocialRedirectPending();
          const message = (err as { message?: string })?.message || t('login.ssoError');
          stashStudentSocialAuthError(message);
          navigate('/login?tipo=aluno', { replace: true });
          return 'error';
        }
      })();
    }

    void recoveryPromise.finally(() => {
      if (mountedRef.current) setProcessing(false);
    });
  }, [authLoading, isAuthenticated, loginStudentWithSso, navigate, recoveryTick, t, userType]);

  if (!processing) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-dark-950/90 backdrop-blur-sm">
      <div className="text-center px-6">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent-400 mx-auto mb-4" />
        <p className="text-white font-medium">{t('login.signingIn')}</p>
      </div>
    </div>
  );
}
