import { Router } from 'express';
import { StudentController } from '../controllers/student.controller';
import { authenticatePersonal, authenticateStudent } from '../middlewares/auth.middleware';

const router = Router();
const studentController = new StudentController();

// Rotas do Personal (gerenciar alunos)
router.post('/', authenticatePersonal, studentController.createStudent.bind(studentController));
router.get('/', authenticatePersonal, studentController.getStudents.bind(studentController));
router.get('/:id', authenticatePersonal, studentController.getStudentById.bind(studentController));
router.put('/:id', authenticatePersonal, studentController.updateStudent.bind(studentController));
router.patch('/:id/training-block', authenticatePersonal, studentController.setTrainingBlock.bind(studentController));
router.post('/:id/reset-workout-program', authenticatePersonal, studentController.resetWorkoutProgram.bind(studentController));
router.delete('/:id', authenticatePersonal, studentController.deleteStudent.bind(studentController));
router.post('/:id/generate-code', authenticatePersonal, studentController.generateAccessCode.bind(studentController));

// Rotas do Aluno (ver seus próprios dados)
router.get('/me/profile', authenticateStudent, studentController.getMyProfile.bind(studentController));
router.patch('/me/profile', authenticateStudent, studentController.updateMyProfile.bind(studentController));
router.post('/me/medical-report', authenticateStudent, studentController.uploadMyMedicalReport.bind(studentController));
router.delete('/me/medical-report', authenticateStudent, studentController.deleteMyMedicalReport.bind(studentController));
router.delete('/me/account', authenticateStudent, studentController.deleteMyAccount.bind(studentController));

export { router as studentRoutes };
