import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { StudentActivationStatus } from '../utils/authToken';

export interface AuthRequest extends Request {
  userId?: string;
  userType?: 'personal' | 'student';
  activationStatus?: StudentActivationStatus;
  firebaseUid?: string;
}

export const authenticateToken = (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: 'Token não fornecido' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as {
      userId: string;
      userType: 'personal' | 'student';
      activationStatus?: StudentActivationStatus;
      firebaseUid?: string;
    };
    req.userId = decoded.userId;
    req.userType = decoded.userType;
    req.activationStatus = decoded.activationStatus;
    req.firebaseUid = decoded.firebaseUid;
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Token inválido' });
  }
};

export const authenticatePersonal = (req: AuthRequest, res: Response, next: NextFunction) => {
  authenticateToken(req, res, () => {
    if (req.userType !== 'personal') {
      return res.status(403).json({ error: 'Acesso negado. Apenas Personal Trainers.' });
    }
    next();
  });
};

export const authenticateStudent = (req: AuthRequest, res: Response, next: NextFunction) => {
  authenticateToken(req, res, () => {
    if (req.userType !== 'student') {
      return res.status(403).json({ error: 'Acesso negado. Apenas Alunos.' });
    }
    if (!req.firebaseUid) {
      return res.status(403).json({ error: 'Sessão de aluno inválida.' });
    }
    next();
  });
};
