import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth.middleware';
import { notificationController } from '../controllers/notification.controller';

const router = Router();

router.get('/', authenticateToken, notificationController.list.bind(notificationController));
router.patch('/read-all', authenticateToken, notificationController.markAllRead.bind(notificationController));
router.patch('/:id/read', authenticateToken, notificationController.markRead.bind(notificationController));

export { router as notificationRoutes };
