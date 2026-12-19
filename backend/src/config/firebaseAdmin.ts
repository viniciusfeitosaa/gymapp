import admin from 'firebase-admin';

let initialized = false;

export function getFirebaseAdmin(): admin.app.App | null {
  if (initialized) {
    return admin.app();
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }

  admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  });
  initialized = true;
  return admin.app();
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseAdmin() !== null;
}
