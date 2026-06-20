import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth.middleware';
import { deviceController } from '../controllers/device.controller';

const router = Router();

router.post('/register', authenticateToken, deviceController.register.bind(deviceController));
router.delete('/unregister', authenticateToken, deviceController.unregister.bind(deviceController));

export { router as deviceRoutes };
