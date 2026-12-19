import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { setNotificationNavigationHandler } from '../lib/notificationNavigation';

export function NotificationRouter() {
  const navigate = useNavigate();

  useEffect(() => {
    setNotificationNavigationHandler((payload) => {
      if (payload.type === 'WORKOUT_COMPLETED') {
        navigate('/personal/home');
        return;
      }

      if (payload.type === 'WORKOUT_PROGRAM_EXPIRED') {
        navigate(
          '/personal/treinos',
          payload.studentId ? { state: { studentId: payload.studentId } } : undefined
        );
      }
    });

    return () => setNotificationNavigationHandler(null);
  }, [navigate]);

  return null;
}
