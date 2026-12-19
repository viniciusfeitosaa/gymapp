import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticateStudent } from '../middlewares/auth.middleware';

const router = Router();
const authController = new AuthController();

// Rotas de autenticação
router.post('/personal/register', authController.registerPersonal.bind(authController));
router.post('/personal/login', authController.loginPersonal.bind(authController));
router.post('/forgot-password', authController.forgotPassword.bind(authController));
router.post('/student/forgot-password', authController.studentForgotPassword.bind(authController));
router.post('/reset-password', authController.resetPassword.bind(authController));
router.post('/student/sso', authController.studentSso.bind(authController));
router.post('/student/bind', authenticateStudent, authController.studentBind.bind(authController));

export { router as authRoutes };
