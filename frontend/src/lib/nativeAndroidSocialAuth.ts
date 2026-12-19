import { Capacitor } from '@capacitor/core';
import {
  hasGymAppSessionToken,
  readStudentSocialRedirectPending,
  type StudentSocialAuthResult,
} from './studentSocialAuth';

const ANDROID_OAUTH_TIMEOUT_MS = 120_000;

type SocialProvider = StudentSocialAuthResult['provider'];

function resolveNativeProvider(providerId?: string | null): SocialProvider {
  if (providerId?.includes('apple')) return 'apple';
  return 'google';
}

async function readNativeIdToken(): Promise<string | null> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  const tokenResult = await FirebaseAuthentication.getIdToken({ forceRefresh: true });
  return tokenResult.token ?? null;
}

/** Lê resultado OAuth pendente no Android (após Custom Tab / activity). */
export async function tryResolveAndroidPendingAuth(): Promise<StudentSocialAuthResult | null> {
  if (Capacitor.getPlatform() !== 'android' || hasGymAppSessionToken()) return null;

  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');

  try {
    const pending = await FirebaseAuthentication.getPendingAuthResult();
    if (pending?.user) {
      const idToken = await readNativeIdToken();
      if (idToken) {
        return {
          idToken,
          provider: resolveNativeProvider(
            pending.credential?.providerId ?? pending.user.providerData?.[0]?.providerId
          ),
        };
      }
    }
  } catch {
    // Nenhum auth pendente no Android
  }

  return null;
}

/**
 * Aguarda retorno do OAuth nativo no Android (resume + getPendingAuthResult).
 * Necessário porque signInWithApple abre Custom Tab e a promise do plugin pode não resolver.
 */
export function waitForAndroidOAuthCompletion(expectedProvider: SocialProvider): Promise<StudentSocialAuthResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let resumeListener: { remove: () => Promise<void> } | null = null;

    const finish = (result: StudentSocialAuthResult | Error, isError = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void resumeListener?.remove();
      if (isError) reject(result);
      else resolve(result as StudentSocialAuthResult);
    };

    const attempt = async (): Promise<boolean> => {
      const pending = await tryResolveAndroidPendingAuth();
      if (pending && pending.provider === expectedProvider) {
        finish(pending);
        return true;
      }

      if (readStudentSocialRedirectPending() !== expectedProvider) return false;

      try {
        const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
        const { user } = await FirebaseAuthentication.getCurrentUser();
        if (!user) return false;

        const idToken = await readNativeIdToken();
        if (!idToken) return false;

        finish({ idToken, provider: expectedProvider });
        return true;
      } catch {
        return false;
      }
    };

    const timer = setTimeout(() => {
      finish(new Error('NATIVE_OAUTH_TIMEOUT'), true);
    }, ANDROID_OAUTH_TIMEOUT_MS);

    void (async () => {
      const { App } = await import('@capacitor/app');
      resumeListener = await App.addListener('resume', () => {
        void (async () => {
          await new Promise((r) => window.setTimeout(r, 400));
          await attempt();
        })();
      });
      await attempt();
    })();
  });
}
