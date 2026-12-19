export type NotificationPayload = {
  type?: string;
  notificationId?: string;
  studentId?: string;
  workoutLogId?: string;
  workoutName?: string;
  studentName?: string;
};

type NavigationHandler = (payload: NotificationPayload) => void;

let navigationHandler: NavigationHandler | null = null;

export function setNotificationNavigationHandler(handler: NavigationHandler | null) {
  navigationHandler = handler;
}

export function navigateFromNotification(payload: NotificationPayload) {
  navigationHandler?.(payload);
}

export const NOTIFICATION_RECEIVED_EVENT = 'gymcode:notification-received';

export function dispatchNotificationReceived() {
  window.dispatchEvent(new CustomEvent(NOTIFICATION_RECEIVED_EVENT));
}
