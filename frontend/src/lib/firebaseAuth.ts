import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  type Auth,
} from 'firebase/auth';

export type SocialAuthProvider = 'google' | 'apple';

function getFirebaseConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  return { apiKey, authDomain, projectId, appId };
}

export function isFirebaseAuthConfigured(): boolean {
  return getFirebaseConfig() !== null;
}

function getFirebaseApp(): FirebaseApp {
  const config = getFirebaseConfig();
  if (!config) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }
  if (getApps().length > 0) {
    return getApps()[0]!;
  }
  return initializeApp(config);
}

function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

async function signInAndGetIdToken(provider: SocialAuthProvider): Promise<{
  idToken: string;
  provider: SocialAuthProvider;
}> {
  const auth = getFirebaseAuth();
  const oauth =
    provider === 'google'
      ? new GoogleAuthProvider()
      : (() => {
          const apple = new OAuthProvider('apple.com');
          apple.addScope('email');
          apple.addScope('name');
          return apple;
        })();

  const result = await signInWithPopup(auth, oauth);
  const idToken = await result.user.getIdToken();
  return { idToken, provider };
}

export function signInWithGoogle() {
  return signInAndGetIdToken('google');
}

export function signInWithApple() {
  return signInAndGetIdToken('apple');
}
