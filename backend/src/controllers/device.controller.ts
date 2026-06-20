import { Response } from 'express';
import { prisma } from '../config/database';
import { AuthRequest } from '../middlewares/auth.middleware';

export class DeviceController {
  async register(req: AuthRequest, res: Response) {
    try {
      const userId = req.userId!;
      const userType = req.userType!;
      const { token, platform } = req.body as { token?: string; platform?: string };

      if (!token || typeof token !== 'string' || token.length < 10) {
        return res.status(400).json({ error: 'Token inválido' });
      }

      const normalizedPlatform = platform === 'ios' || platform === 'android' ? platform : null;
      if (!normalizedPlatform) {
        return res.status(400).json({ error: 'Plataforma inválida' });
      }

      const device = await prisma.pushDevice.upsert({
        where: { token },
        create: {
          token,
          platform: normalizedPlatform,
          userId,
          userType,
        },
        update: {
          userId,
          userType,
          platform: normalizedPlatform,
          lastSeenAt: new Date(),
        },
      });

      res.status(201).json(device);
    } catch (error) {
      console.error('Register device error:', error);
      res.status(500).json({ error: 'Erro ao registrar dispositivo' });
    }
  }

  async unregister(req: AuthRequest, res: Response) {
    try {
      const userId = req.userId!;
      const { token } = req.body as { token?: string };

      if (!token || typeof token !== 'string') {
        return res.status(400).json({ error: 'Token inválido' });
      }

      await prisma.pushDevice.deleteMany({
        where: { token, userId },
      });

      res.status(204).send();
    } catch (error) {
      console.error('Unregister device error:', error);
      res.status(500).json({ error: 'Erro ao remover dispositivo' });
    }
  }
}

export const deviceController = new DeviceController();
