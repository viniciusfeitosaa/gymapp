import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { api } from '../services/api';
import { isCapacitorApp } from './capacitorApp';
import { dispatchNotificationReceived, navigateFromNotification, type NotificationPayload } from './notificationNavigation';

let currentToken: string | null = null;
let listenersAttached = false;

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

function attachListeners() {
  PushNotifications.addListener('registration', async (event) => {
    currentToken = event.value;
    try {
      await registerTokenWithBackend(event.value);
    } catch (error) {
      console.warn('[Push] Falha ao registrar token no backend:', error);
    }
  });

  PushNotifications.addListener('registrationError', (error) => {
    console.error('[Push] Erro de registro:', error);
  });

  PushNotifications.addListener('pushNotificationReceived', () => {
    dispatchNotificationReceived();
  });

  PushNotifications.addListener('pushNotificationActionPerformed', (event) => {
    const payload = parsePayload(event.notification.data as Record<string, unknown> | undefined);
    navigateFromNotification(payload);
    dispatchNotificationReceived();
  });
}

export async function initPushNotifications() {
  if (!isCapacitorApp()) return;

  const platform = Capacitor.getPlatform();
  if (platform !== 'ios' && platform !== 'android') return;

  if (!listenersAttached) {
    attachListeners();
    listenersAttached = true;
  }

  let permission = await PushNotifications.checkPermissions();
  if (permission.receive === 'prompt') {
    permission = await PushNotifications.requestPermissions();
  }
  if (permission.receive !== 'granted') return;

  await PushNotifications.register();
}

export async function unregisterPushDevice() {
  if (!currentToken) return;

  const token = currentToken;
  currentToken = null;

  try {
    await api.delete('/devices/unregister', { data: { token } });
  } catch (error) {
    console.warn('[Push] Falha ao remover token:', error);
  }
}

export function getCurrentPushToken() {
  return currentToken;
}
