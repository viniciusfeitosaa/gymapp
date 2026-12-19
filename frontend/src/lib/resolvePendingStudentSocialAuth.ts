import { Capacitor } from '@capacitor/core';
import { tryResolveAndroidPendingAuth } from './nativeAndroidSocialAuth';
import { completeStudentSocialRedirectSignIn, isFirebaseAuthConfigured } from './firebaseAuth';
import {
  clearStudentSocialRedirectPending,
  hasGymAppSessionToken,
  readStudentSocialRedirectPending,
  type StudentSocialAuthResult,
} from './studentSocialAuth';

async function readNativeIdToken(): Promise<string | null> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  const tokenResult = await FirebaseAuthentication.getIdToken({ forceRefresh: true });
  return tokenResult.token ?? null;
}

async function resolveNativePendingStudentSocialAuth(): Promise<StudentSocialAuthResult | null> {
  if (hasGymAppSessionToken()) return null;

  if (Capacitor.getPlatform() === 'android') {
    const pending = await tryResolveAndroidPendingAuth();
    if (pending) {
      clearStudentSocialRedirectPending();
      return pending;
    }
  }

  const pendingProvider = readStudentSocialRedirectPending();
  if (!pendingProvider) return null;

  try {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const { user } = await FirebaseAuthentication.getCurrentUser();
    if (!user) return null;

    const idToken = await readNativeIdToken();
    if (!idToken) return null;

    clearStudentSocialRedirectPending();
    return { idToken, provider: pendingProvider };
  } catch {
    return null;
  }
}

let webRecoveryPromise: Promise<StudentSocialAuthResult | null> | null = null;

/** Inicia recuperação web o mais cedo possível (main.tsx, antes do React). */
export function startWebStudentSocialAuthRecovery(): Promise<StudentSocialAuthResult | null> | null {
  if (Capacitor.isNativePlatform() || !isFirebaseAuthConfigured()) return null;
  if (hasGymAppSessionToken()) return null;
  if (!webRecoveryPromise) {
    webRecoveryPromise = completeStudentSocialRedirectSignIn();
  }
  return webRecoveryPromise;
}

export function getWebStudentSocialAuthRecovery(): Promise<StudentSocialAuthResult | null> | null {
  return webRecoveryPromise;
}

/** Recupera login social pendente (redirect web ou sessão nativa após Google/Apple). */
export async function resolvePendingStudentSocialAuth(): Promise<StudentSocialAuthResult | null> {
  if (Capacitor.isNativePlatform()) {
    return resolveNativePendingStudentSocialAuth();
  }
  if (!isFirebaseAuthConfigured()) return null;
  return (await getWebStudentSocialAuthRecovery()) ?? completeStudentSocialRedirectSignIn();
}
