import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '../services/api';
import { NOTIFICATION_RECEIVED_EVENT } from '../lib/notificationNavigation';
import type { AppNotification, NotificationListResponse } from '../types/notification';

type PersonalNotificationCenterProps = {
  className?: string;
  iconClassName?: string;
  compact?: boolean;
};

function formatWhen(iso: string, locale: string) {
  try {
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function PersonalNotificationCenter({
  className = '',
  iconClassName = 'w-5 h-5',
  compact = false,
}: PersonalNotificationCenterProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.get<NotificationListResponse>('/notifications', {
        params: { limit: 20 },
      });
      setItems(response.data.items);
      setUnreadCount(response.data.unreadCount);
    } catch (error) {
      console.warn('[Notifications] Falha ao carregar:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void loadNotifications();
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [loadNotifications]);

  useEffect(() => {
    const onReceived = () => {
      void loadNotifications();
    };
    window.addEventListener(NOTIFICATION_RECEIVED_EVENT, onReceived);
    return () => window.removeEventListener(NOTIFICATION_RECEIVED_EVENT, onReceived);
  }, [loadNotifications]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void loadNotifications();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const handleOpen = () => {
    setOpen((value) => !value);
    if (!open) void loadNotifications();
  };

  const handleItemClick = async (notification: AppNotification) => {
    if (!notification.read) {
      try {
        await api.patch(`/notifications/${notification.id}/read`);
        setItems((prev) =>
          prev.map((item) => (item.id === notification.id ? { ...item, read: true } : item))
        );
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch (error) {
        console.warn('[Notifications] Falha ao marcar como lida:', error);
      }
    }

    setOpen(false);

    if (notification.type === 'WORKOUT_COMPLETED') {
      navigate('/personal/home');
      return;
    }

    if (notification.type === 'WORKOUT_PROGRAM_EXPIRED') {
      const studentId =
        typeof notification.data?.studentId === 'string' ? notification.data.studentId : undefined;
      navigate('/personal/treinos', studentId ? { state: { studentId } } : undefined);
      return;
    }

    if (notification.type === 'STUDENT_MEDICAL_UPDATE') {
      navigate('/personal/alunos');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setItems((prev) => prev.map((item) => ({ ...item, read: true })));
      setUnreadCount(0);
    } catch (error) {
      console.warn('[Notifications] Falha ao marcar todas:', error);
    }
  };

  return (
    <div ref={panelRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={handleOpen}
        className={
          compact
            ? 'relative flex h-10 w-10 items-center justify-center rounded-lg p-0 text-dark-600 transition-all duration-200 hover:bg-accent-50 hover:text-accent-600'
            : 'relative rounded-lg p-1.5 text-dark-600 transition-all duration-200 hover:bg-accent-50 hover:text-accent-600 md:rounded-xl md:p-2.5'
        }
        title={t('personal.notifications.title')}
        aria-label={t('personal.notifications.title')}
        aria-expanded={open}
      >
        <Bell className={iconClassName} />
        {unreadCount > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[1.125rem] h-[1.125rem] px-1 rounded-full bg-accent-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border border-dark-100 bg-white shadow-strong z-[60] overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-dark-100 bg-dark-50/60">
            <h3 className="text-sm font-display font-bold text-dark-900">
              {t('personal.notifications.title')}
            </h3>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent-600 hover:text-accent-700"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {t('personal.notifications.markAllRead')}
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {loading && items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-dark-500 text-center">
                {t('personal.notifications.loading')}
              </p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-dark-500 text-center">
                {t('personal.notifications.empty')}
              </p>
            ) : (
              items.map((notification) => (
                <button
                  key={notification.id}
                  type="button"
                  onClick={() => void handleItemClick(notification)}
                  className={`w-full text-left px-4 py-3 border-b border-dark-50 hover:bg-dark-50/80 transition-colors ${
                    notification.read ? 'opacity-75' : 'bg-accent-50/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-dark-900">{notification.title}</p>
                    {!notification.read && (
                      <span className="mt-1 w-2 h-2 rounded-full bg-accent-500 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-dark-600 mt-1">{notification.body}</p>
                  <p className="text-[10px] text-dark-400 mt-2">
                    {formatWhen(notification.createdAt, i18n.language)}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
