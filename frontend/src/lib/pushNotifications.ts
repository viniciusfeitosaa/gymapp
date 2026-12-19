import { Capacitor } from '@capacitor/core';
import { api } from '../services/api';
import { isCapacitorApp } from './capacitorApp';
import { dispatchNotificationReceived, navigateFromNotification, type NotificationPayload } from './notificationNavigation';

type FirebaseMessagingModule = typeof import('@capacitor-firebase/messaging');

let currentToken: string | null = null;
let listenersAttached = false;
let messagingModulePromise: Promise<FirebaseMessagingModule> | null = null;

async function getFirebaseMessagingModule(): Promise<FirebaseMessagingModule> {
  if (!messagingModulePromise) {
    messagingModulePromise = import('@capacitor-firebase/messaging');
  }
  return messagingModulePromise;
}

function parsePayload(data: Record<string, unknown> | undefined): NotificationPayload {
  if (!data) return {};
  return {
    type: typeof data.type === 'string' ? data.type : undefined,
    notificationId: typeof data.notificationId === 'string' ? data.notificationId : undefined,
    studentId: typeof data.studentId === 'string' ? data.studentId : undefined,
    workoutLogId: typeof data.workoutLogId === 'string' ? data.workoutLogId : undefined,
    workoutName: typeof data.workoutName === 'string' ? data.workoutName : undefined,
    studentName: typeof data.studentName === 'string' ? data.studentName : undefined,
  };
}

async function registerTokenWithBackend(token: string) {
  const platform = Capacitor.getPlatform();
  if (platform !== 'ios' && platform !== 'android') return;

  await api.post('/devices/register', { token, platform });
}

async function attachListeners() {
  const { FirebaseMessaging } = await getFirebaseMessagingModule();

  FirebaseMessaging.addListener('tokenReceived', async (event) => {
    currentToken = event.token;
    try {
      await registerTokenWithBackend(event.token);
    } catch (error) {
      console.warn('[Push] Falha ao registrar token no backend:', error);
    }
  });

  FirebaseMessaging.addListener('notificationReceived', () => {
    dispatchNotificationReceived();
  });

  FirebaseMessaging.addListener('notificationActionPerformed', (event) => {
    const data = event.notification?.data as Record<string, unknown> | undefined;
    const payload = parsePayload(data);
    navigateFromNotification(payload);
    dispatchNotificationReceived();
  });
}

export async function initPushNotifications() {
  if (!isCapacitorApp()) return;

  const platform = Capacitor.getPlatform();
  if (platform !== 'ios' && platform !== 'android') return;

  try {
    const { FirebaseMessaging } = await getFirebaseMessagingModule();

    if (!listenersAttached) {
      await attachListeners();
      listenersAttached = true;
    }

    let permission = await FirebaseMessaging.checkPermissions();
    if (permission.receive === 'prompt') {
      permission = await FirebaseMessaging.requestPermissions();
    }
    if (permission.receive !== 'granted') return;

    const { token } = await FirebaseMessaging.getToken();
    currentToken = token;
    try {
      await registerTokenWithBackend(token);
    } catch (error) {
      console.warn('[Push] Falha ao registrar token inicial:', error);
    }
  } catch (error) {
    console.warn('[Push] Plugin indisponível ou falhou ao iniciar:', error);
  }
}

export async function unregisterPushDevice() {
  if (!currentToken) return;

  const token = currentToken;
  currentToken = null;

  try {
    await api.delete('/devices/unregister', { data: { token } });
    const { FirebaseMessaging } = await getFirebaseMessagingModule();
    await FirebaseMessaging.deleteToken();
  } catch (error) {
    console.warn('[Push] Falha ao remover token:', error);
  }
}

export function getCurrentPushToken() {
  return currentToken;
}
