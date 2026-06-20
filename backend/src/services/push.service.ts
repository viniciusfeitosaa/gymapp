import admin from 'firebase-admin';

let initialized = false;

function initFirebase(): boolean {
  if (initialized) return true;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    return false;
  }

  admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  });
  initialized = true;
  return true;
}

export function isPushConfigured(): boolean {
  return initFirebase();
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export async function sendPushToTokens(
  tokens: string[],
  title: string,
  body: string,
  data: Record<string, string>
): Promise<{ successCount: number; invalidTokens: string[] }> {
  if (!initFirebase() || tokens.length === 0) {
    return { successCount: 0, invalidTokens: [] };
  }

  const response = await admin.messaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    data,
    android: { priority: 'high' },
    apns: {
      payload: {
        aps: {
          sound: 'default',
          badge: 1,
        },
      },
    },
  });

  const invalidTokens: string[] = [];
  response.responses.forEach((resp, index) => {
    if (!resp.success && resp.error?.code && INVALID_TOKEN_CODES.has(resp.error.code)) {
      invalidTokens.push(tokens[index]);
    }
  });

  return { successCount: response.successCount, invalidTokens };
}
