import { Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { AuthRequest } from './auth.middleware';

/** Bloqueia alunos PENDING de acessar treinos e dados sensíveis. */
export const requireActiveStudent = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (req.userType !== 'student') {
    return res.status(403).json({ error: 'Acesso negado.' });
  }

  if (req.activationStatus !== 'ACTIVE') {
    return res.status(403).json({
      error: 'Conta aguardando vínculo. Informe o código do seu personal.',
      code: 'ACTIVATION_REQUIRED',
    });
  }

  if (!req.userId) {
    return res.status(403).json({ code: 'ACTIVATION_REQUIRED' });
  }

  const student = await prisma.student.findUnique({
    where: { id: req.userId },
    select: { activationStatus: true, firebaseUid: true },
  });

  if (!student || student.activationStatus !== 'ACTIVE' || !student.firebaseUid) {
    return res.status(403).json({
      error: 'Conta aguardando vínculo. Informe o código do seu personal.',
      code: 'ACTIVATION_REQUIRED',
    });
  }

  next();
};
