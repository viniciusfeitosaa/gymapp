import { getFirebaseAdmin, isFirebaseConfigured } from '../config/firebaseAdmin';

export type VerifiedFirebaseUser = {
  uid: string;
  email?: string;
  provider: 'google' | 'apple' | 'password' | 'unknown';
};

function resolveProvider(signInProvider?: string): VerifiedFirebaseUser['provider'] {
  if (!signInProvider) return 'unknown';
  if (signInProvider.includes('google')) return 'google';
  if (signInProvider.includes('apple')) return 'apple';
  if (signInProvider === 'password') return 'password';
  return 'unknown';
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  if (!isFirebaseConfigured()) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }

  const app = getFirebaseAdmin();
  if (!app) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }

  const decoded = await app.auth().verifyIdToken(idToken);
  const provider = resolveProvider(decoded.firebase?.sign_in_provider);

  return {
    uid: decoded.uid,
    email: decoded.email,
    provider,
  };
}
