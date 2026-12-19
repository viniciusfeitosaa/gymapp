export interface AppNotification {
  id: string;
  recipientId: string;
  recipientType: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown> | null;
  read: boolean;
  pushSent: boolean;
  createdAt: string;
}

export interface NotificationListResponse {
  items: AppNotification[];
  unreadCount: number;
  nextCursor: string | null;
}
