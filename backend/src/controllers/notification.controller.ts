import { Response } from 'express';
import { prisma } from '../config/database';
import { AuthRequest } from '../middlewares/auth.middleware';

export class NotificationController {
  async list(req: AuthRequest, res: Response) {
    try {
      const recipientId = req.userId!;
      const recipientType = req.userType!;
      const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit), 10) || 20));
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;

      const where = { recipientId, recipientType };

      const [notifications, unreadCount] = await Promise.all([
        prisma.notification.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit + 1,
          ...(cursor
            ? {
                cursor: { id: cursor },
                skip: 1,
              }
            : {}),
        }),
        prisma.notification.count({
          where: { ...where, read: false },
        }),
      ]);

      const hasMore = notifications.length > limit;
      const items = hasMore ? notifications.slice(0, limit) : notifications;
      const nextCursor = hasMore ? items[items.length - 1]?.id : null;

      res.json({ items, unreadCount, nextCursor });
    } catch (error) {
      console.error('List notifications error:', error);
      res.status(500).json({ error: 'Erro ao buscar notificações' });
    }
  }

  async markRead(req: AuthRequest, res: Response) {
    try {
      const recipientId = req.userId!;
      const recipientType = req.userType!;
      const { id } = req.params;

      const result = await prisma.notification.updateMany({
        where: { id, recipientId, recipientType },
        data: { read: true },
      });

      if (result.count === 0) {
        return res.status(404).json({ error: 'Notificação não encontrada' });
      }

      res.json({ ok: true });
    } catch (error) {
      console.error('Mark notification read error:', error);
      res.status(500).json({ error: 'Erro ao marcar notificação' });
    }
  }

  async markAllRead(req: AuthRequest, res: Response) {
    try {
      const recipientId = req.userId!;
      const recipientType = req.userType!;

      await prisma.notification.updateMany({
        where: { recipientId, recipientType, read: false },
        data: { read: true },
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('Mark all notifications read error:', error);
      res.status(500).json({ error: 'Erro ao marcar notificações' });
    }
  }
}

export const notificationController = new NotificationController();
