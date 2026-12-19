import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from '../config/database';
import { z } from 'zod';
import { signAuthToken } from '../utils/authToken';
import { verifyFirebaseIdToken } from '../utils/firebaseAuth';
import { AuthRequest } from '../middlewares/auth.middleware';
import { buildPasswordResetEmail, buildStudentPasswordResetEmail, buildStudentActivationReminderEmail, isEmailConfigured, sendMail } from '../services/email.service';
import { getFirebaseAdmin, isFirebaseConfigured } from '../config/firebaseAdmin';

// Schemas de validação
const registerSchema = z.object({
  name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres'),
  email: z.string().email('Email inválido'),
  password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres'),
  phone: z.string().optional(),
  cref: z.string().optional(),
  address: z.string().optional(),
  addressNumber: z.string().optional(),
  complement: z.string().optional(),
  province: z.string().optional(),
  postalCode: z.string().optional(),
});

const loginPersonalSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'Senha é obrigatória'),
});

const studentSsoSchema = z.object({
  idToken: z.string().min(20, 'Token de autenticação inválido'),
});

const studentBindSchema = z.object({
  accessCode: z.string().length(5, 'Código deve ter 5 caracteres'),
  personalId: z.string().uuid().optional(),
  confirmTransfer: z.boolean().optional(),
  authProvider: z.enum(['google', 'apple', 'password']).optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().email('Email inválido'),
});

const resetPasswordSchema = z.object({
  token: z.string().min(32, 'Token inválido'),
  password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres'),
});

const RESET_TOKEN_HOURS = 1;

function getFrontendBaseUrl(): string {
  const url = process.env.FRONTEND_URL || process.env.VITE_APP_URL || 'http://localhost';
  return url.replace(/\/$/, '');
}

// Bloqueio após 2 tentativas erradas: 5 minutos
const MAX_LOGIN_ATTEMPTS = 2;
const LOCKOUT_MINUTES = 5;
const LOCKOUT_MS = LOCKOUT_MINUTES * 60 * 1000;

type LockoutEntry = { count: number; blockedUntil: number };
const loginLockout = new Map<string, LockoutEntry>();

function normalizeIp(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const trimmed = ip.trim();
  if (trimmed === '::1' || trimmed === '::ffff:127.0.0.1') return '127.0.0.1';
  if (trimmed.startsWith('::ffff:')) return trimmed.slice(7);
  return trimmed;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return normalizeIp(forwarded.split(',')[0]?.trim());
  }
  const ip = req.ip ?? (req as any).socket?.remoteAddress ?? (req as any).connection?.remoteAddress;
  return normalizeIp(ip);
}

function isLockedOut(key: string): { locked: boolean; remainingMs?: number } {
  const entry = loginLockout.get(key);
  if (!entry) return { locked: false };
  if (Date.now() < entry.blockedUntil) {
    return { locked: true, remainingMs: entry.blockedUntil - Date.now() };
  }
  loginLockout.delete(key);
  return { locked: false };
}

function recordFailedAttempt(key: string): void {
  const entry = loginLockout.get(key);
  const now = Date.now();
  if (!entry) {
    loginLockout.set(key, { count: 1, blockedUntil: 0 });
    return;
  }
  const count = entry.count + 1;
  const blockedUntil = count >= MAX_LOGIN_ATTEMPTS ? now + LOCKOUT_MS : 0;
  loginLockout.set(key, { count, blockedUntil });
}

function clearLockout(key: string): void {
  loginLockout.delete(key);
}

const studentPersonalSelect = {
  id: true,
  name: true,
  phone: true,
  logoUrl: true,
  brandPrimaryColor: true,
  brandSecondaryColor: true,
} as const;

function serializeStudentUser(student: {
  id: string;
  name: string;
  trainingDays: string[];
  paymentDueDay: number | null;
  isTrainingBlocked: boolean;
  activationStatus: string;
  personalTrainer: {
    id: string;
    name: string;
    phone: string | null;
    logoUrl: string | null;
    brandPrimaryColor: string | null;
    brandSecondaryColor: string | null;
  };
}) {
  return {
    id: student.id,
    name: student.name,
    trainingDays: student.trainingDays,
    paymentDueDay: student.paymentDueDay,
    isTrainingBlocked: student.isTrainingBlocked,
    activationStatus: student.activationStatus,
    personalTrainer: student.personalTrainer,
  };
}

export class AuthController {
  // Cadastro de Personal Trainer
  async registerPersonal(req: Request, res: Response) {
    try {
      const data = registerSchema.parse(req.body);

      // Verificar se email já existe
      const existingPersonal = await prisma.personalTrainer.findUnique({
        where: { email: data.email },
      });

      if (existingPersonal) {
        return res.status(400).json({ error: 'Email já cadastrado' });
      }

      // Hash da senha
      const hashedPassword = await bcrypt.hash(data.password, 10);

      // Criar Personal Trainer
      const personal = await prisma.personalTrainer.create({
        data: {
          name: data.name,
          email: data.email,
          password: hashedPassword,
          phone: data.phone,
          address: data.address || null,
          addressNumber: data.addressNumber || null,
          complement: data.complement || null,
          province: data.province || null,
          postalCode: data.postalCode ? data.postalCode.replace(/\D/g, '').slice(0, 8) : null,
          cref: data.cref,
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          cref: true,
          createdAt: true,
        },
      });

      // Gerar token JWT
      const token = signAuthToken({ userId: personal.id, userType: 'personal' });

      res.status(201).json({
        message: 'Personal Trainer cadastrado com sucesso!',
        user: personal,
        token,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Register error:', error);
      res.status(500).json({ error: 'Erro ao cadastrar Personal Trainer' });
    }
  }

  // Login de Personal Trainer
  async loginPersonal(req: Request, res: Response) {
    try {
      const data = loginPersonalSchema.parse(req.body);
      const lockKey = `personal:${data.email.toLowerCase()}`;

      const lock = isLockedOut(lockKey);
      if (lock.locked && lock.remainingMs !== undefined) {
        const minutes = Math.ceil(lock.remainingMs / 60000);
        return res.status(429).json({
          error: 'Muitas tentativas de login. Aguarde 5 minutos para tentar novamente.',
          lockoutMinutes: minutes,
        });
      }

      // Buscar Personal Trainer
      const personal = await prisma.personalTrainer.findUnique({
        where: { email: data.email },
        select: { id: true, name: true, email: true, phone: true, taxId: true, cref: true, password: true, logoUrl: true, brandPrimaryColor: true, brandSecondaryColor: true, address: true, addressNumber: true, complement: true, province: true, postalCode: true, maxStudentsAllowed: true },
      });

      if (!personal) {
        recordFailedAttempt(lockKey);
        return res.status(400).json({ error: 'Email ou senha incorretos' });
      }

      // Verificar senha
      const validPassword = await bcrypt.compare(data.password, personal.password);

      if (!validPassword) {
        recordFailedAttempt(lockKey);
        return res.status(400).json({ error: 'Email ou senha incorretos' });
      }

      clearLockout(lockKey);

      // Gerar token JWT
      const token = signAuthToken({ userId: personal.id, userType: 'personal' });

      res.json({
        message: 'Login realizado com sucesso!',
        user: {
          id: personal.id,
          name: personal.name,
          email: personal.email,
          phone: personal.phone,
          taxId: personal.taxId ?? undefined,
          cref: personal.cref,
          maxStudentsAllowed: personal.maxStudentsAllowed ?? 2,
          logoUrl: personal.logoUrl ?? undefined,
          brandPrimaryColor: personal.brandPrimaryColor ?? undefined,
          brandSecondaryColor: personal.brandSecondaryColor ?? undefined,
          address: personal.address ?? undefined,
          addressNumber: personal.addressNumber ?? undefined,
          complement: personal.complement ?? undefined,
          province: personal.province ?? undefined,
          postalCode: personal.postalCode ?? undefined,
        },
        token,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Login error:', error);
      res.status(500).json({ error: 'Erro ao fazer login' });
    }
  }

  // SSO do aluno (Google / Apple via Firebase)
  async studentSso(req: Request, res: Response) {
    try {
      const { idToken } = studentSsoSchema.parse(req.body);
      const verified = await verifyFirebaseIdToken(idToken);

      const student = await prisma.student.findUnique({
        where: { firebaseUid: verified.uid },
        include: { personalTrainer: { select: studentPersonalSelect } },
      });

      if (student?.activationStatus === 'ACTIVE') {
        const token = signAuthToken({
          userId: student.id,
          userType: 'student',
          activationStatus: 'ACTIVE',
          firebaseUid: verified.uid,
        });
        return res.json({
          message: 'Login realizado com sucesso!',
          activationStatus: 'ACTIVE',
          authProvider: verified.provider,
          user: serializeStudentUser(student),
          token,
        });
      }

      if (student) {
        const token = signAuthToken({
          userId: student.id,
          userType: 'student',
          activationStatus: 'PENDING',
          firebaseUid: verified.uid,
        });
        return res.json({
          message: 'Informe o código do seu personal para concluir o vínculo.',
          activationStatus: 'PENDING',
          authProvider: verified.provider,
          user: serializeStudentUser(student),
          token,
        });
      }

      const token = signAuthToken({
        userId: '',
        userType: 'student',
        activationStatus: 'PENDING',
        firebaseUid: verified.uid,
      });

      res.json({
        message: 'Informe o código do seu personal para concluir o vínculo.',
        activationStatus: 'PENDING',
        authProvider: verified.provider,
        user: null,
        token,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      if (error instanceof Error && error.message === 'FIREBASE_NOT_CONFIGURED') {
        return res.status(503).json({ error: 'Autenticação social indisponível no servidor.' });
      }
      console.error('Student SSO error:', error);
      res.status(401).json({ error: 'Não foi possível validar o login social.' });
    }
  }

  // Vincula Firebase UID ao registro do aluno via código de 5 dígitos
  async studentBind(req: AuthRequest, res: Response) {
    try {
      const data = studentBindSchema.parse(req.body);
      const firebaseUid = req.firebaseUid;
      if (!firebaseUid) {
        return res.status(401).json({ error: 'Sessão inválida. Faça login novamente.' });
      }

      const ip = getClientIp(req);
      const lockKey = `student-bind:${ip}`;
      const lock = isLockedOut(lockKey);
      if (lock.locked && lock.remainingMs !== undefined) {
        const minutes = Math.ceil(lock.remainingMs / 60000);
        return res.status(429).json({
          error: 'Muitas tentativas. Aguarde 5 minutos para tentar novamente.',
          lockoutMinutes: minutes,
        });
      }

      const student = await prisma.student.findUnique({
        where: { accessCode: data.accessCode.toUpperCase() },
        include: { personalTrainer: { select: studentPersonalSelect } },
      });

      if (!student) {
        recordFailedAttempt(lockKey);
        return res.status(400).json({ error: 'Código inválido' });
      }

      if (data.personalId && student.personalTrainerId !== data.personalId) {
        recordFailedAttempt(lockKey);
        return res.status(400).json({
          error: 'Este código não pertence ao personal do convite.',
          code: 'PERSONAL_MISMATCH',
        });
      }

      const existingByUid = await prisma.student.findUnique({
        where: { firebaseUid },
      });

      if (existingByUid && existingByUid.id !== student.id) {
        if (!data.confirmTransfer) {
          return res.status(409).json({
            error: 'Sua conta já está vinculada a outro código. Confirme para trocar de vínculo.',
            code: 'TRANSFER_REQUIRED',
          });
        }
        await prisma.student.update({
          where: { id: existingByUid.id },
          data: { firebaseUid: null, activationStatus: 'PENDING' },
        });
      }

      if (student.firebaseUid && student.firebaseUid !== firebaseUid) {
        return res.status(409).json({
          error: 'Este código já está vinculado a outra conta.',
          code: 'CODE_ALREADY_BOUND',
        });
      }

      clearLockout(lockKey);

      const provider = data.authProvider ?? student.authProvider ?? 'google';

      const updated = await prisma.student.update({
        where: { id: student.id },
        data: {
          firebaseUid,
          authProvider: provider,
          activationStatus: 'ACTIVE',
          linkedAt: new Date(),
        },
        include: { personalTrainer: { select: studentPersonalSelect } },
      });

      const token = signAuthToken({
        userId: updated.id,
        userType: 'student',
        activationStatus: 'ACTIVE',
        firebaseUid,
      });

      res.json({
        message: 'Conta vinculada com sucesso!',
        activationStatus: 'ACTIVE',
        user: serializeStudentUser(updated),
        token,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Student bind error:', error);
      res.status(500).json({ error: 'Erro ao vincular conta' });
    }
  }

  async forgotPassword(req: Request, res: Response) {
    const genericMessage =
      'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha em alguns minutos.';

    try {
      const { email } = forgotPasswordSchema.parse(req.body);
      const normalizedEmail = email.toLowerCase().trim();

      const personal = await prisma.personalTrainer.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
        select: { id: true, name: true, email: true },
      });

      if (!personal) {
        return res.json({ message: genericMessage });
      }

      if (!isEmailConfigured()) {
        console.error('[forgotPassword] Maddy/SMTP não configurado (MADDY_SMTP_PASS no .env).');
        return res.status(503).json({
          error: 'Envio de e-mail indisponível. Configure o Maddy (veja EMAIL.md) e rode ./scripts/setup-maddy-email.sh',
        });
      }

      await prisma.passwordResetToken.deleteMany({
        where: { email: personal.email },
      });

      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + RESET_TOKEN_HOURS * 60 * 60 * 1000);

      await prisma.passwordResetToken.create({
        data: {
          email: personal.email,
          token,
          expiresAt,
        },
      });

      const resetUrl = `${getFrontendBaseUrl()}/reset-password?token=${token}`;
      const emailContent = buildPasswordResetEmail({
        name: personal.name,
        resetUrl,
      });

      await sendMail({
        to: personal.email,
        ...emailContent,
      });

      return res.json({ message: genericMessage });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Forgot password error:', error);
      return res.status(500).json({ error: 'Erro ao processar solicitação' });
    }
  }

  async studentForgotPassword(req: Request, res: Response) {
    const genericMessage =
      'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha em alguns minutos.';

    try {
      const { email } = forgotPasswordSchema.parse(req.body);
      const normalizedEmail = email.toLowerCase().trim();

      if (!isFirebaseConfigured()) {
        return res.status(503).json({
          error: 'Autenticação de alunos indisponível no momento. Tente novamente mais tarde.',
        });
      }

      if (!isEmailConfigured()) {
        return res.status(503).json({
          error: 'Envio de e-mail indisponível. Tente novamente mais tarde.',
        });
      }

      const student = await prisma.student.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
        select: { name: true, accessCode: true, firebaseUid: true, activationStatus: true },
      });

      if (!student) {
        console.log(`[studentForgotPassword] e-mail não cadastrado: ${normalizedEmail}`);
        return res.json({ message: genericMessage });
      }

      const admin = getFirebaseAdmin()!;
      let firebaseLink: string;
      try {
        firebaseLink = await admin.auth().generatePasswordResetLink(normalizedEmail, {
          url: `${getFrontendBaseUrl()}/login`,
        });
      } catch (firebaseError: unknown) {
        const code = (firebaseError as { code?: string })?.code;
        if (code === 'auth/user-not-found') {
          const activateUrl = `${getFrontendBaseUrl()}/vincular?code=${encodeURIComponent(student.accessCode)}`;
          const firstName = student.name.trim().split(/\s+/)[0] || student.name;
          const emailContent = buildStudentActivationReminderEmail({
            name: firstName,
            accessCode: student.accessCode,
            activateUrl,
          });
          await sendMail({ to: normalizedEmail, ...emailContent });
          console.log(`[studentForgotPassword] e-mail de ativação enviado: ${normalizedEmail}`);
          return res.json({ message: genericMessage });
        }
        throw firebaseError;
      }

      const oobCode = new URL(firebaseLink).searchParams.get('oobCode');
      if (!oobCode) {
        console.error('[studentForgotPassword] oobCode ausente no link Firebase');
        return res.status(500).json({ error: 'Erro ao gerar link de redefinição' });
      }

      const resetUrl = `${getFrontendBaseUrl()}/student/reset-password?oobCode=${encodeURIComponent(oobCode)}`;
      const firstName = student.name.trim().split(/\s+/)[0] || student.name;
      const emailContent = buildStudentPasswordResetEmail({
        name: firstName,
        resetUrl,
      });

      await sendMail({
        to: normalizedEmail,
        ...emailContent,
      });

      console.log(
        `[studentForgotPassword] e-mail de redefinição enviado: ${normalizedEmail} (dbUid=${student.firebaseUid ? 'sim' : 'não'}, status=${student.activationStatus})`
      );

      return res.json({ message: genericMessage });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Student forgot password error:', error);
      return res.status(500).json({ error: 'Erro ao processar solicitação' });
    }
  }

  async resetPassword(req: Request, res: Response) {
    try {
      const { token, password } = resetPasswordSchema.parse(req.body);

      const resetRecord = await prisma.passwordResetToken.findUnique({
        where: { token },
      });

      if (!resetRecord || resetRecord.expiresAt < new Date()) {
        if (resetRecord) {
          await prisma.passwordResetToken.delete({ where: { id: resetRecord.id } });
        }
        return res.status(400).json({ error: 'Link inválido ou expirado. Solicite um novo e-mail.' });
      }

      const personal = await prisma.personalTrainer.findUnique({
        where: { email: resetRecord.email },
        select: { id: true },
      });

      if (!personal) {
        await prisma.passwordResetToken.delete({ where: { id: resetRecord.id } });
        return res.status(400).json({ error: 'Link inválido ou expirado. Solicite um novo e-mail.' });
      }

      const hashedPassword = await bcrypt.hash(password, 10);

      await prisma.$transaction([
        prisma.personalTrainer.update({
          where: { id: personal.id },
          data: { password: hashedPassword },
        }),
        prisma.passwordResetToken.delete({ where: { id: resetRecord.id } }),
      ]);

      return res.json({ message: 'Senha redefinida com sucesso! Você já pode fazer login.' });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Reset password error:', error);
      return res.status(500).json({ error: 'Erro ao redefinir senha' });
    }
  }
}
