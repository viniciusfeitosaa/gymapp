import { Router } from 'express';
import { WorkoutController } from '../controllers/workout.controller';
import { authenticatePersonal, authenticateStudent } from '../middlewares/auth.middleware';
import { requireActiveStudent } from '../middlewares/studentActivation.middleware';

const router = Router();
const workoutController = new WorkoutController();

// Rotas do Personal
router.get('/', authenticatePersonal, workoutController.getAllWorkouts.bind(workoutController));
router.get('/youtube/suggestions', authenticatePersonal, workoutController.getYoutubeSuggestions.bind(workoutController));
router.get('/image/suggestions', authenticatePersonal, workoutController.getImageSuggestions.bind(workoutController));
router.post('/exercise-image', authenticatePersonal, workoutController.uploadExerciseImage.bind(workoutController));
router.post('/', authenticatePersonal, workoutController.createWorkout.bind(workoutController));
router.get('/student/:studentId', authenticatePersonal, workoutController.getStudentWorkouts.bind(workoutController));
router.put('/:id', authenticatePersonal, workoutController.updateWorkout.bind(workoutController));
router.delete('/:id', authenticatePersonal, workoutController.deleteWorkout.bind(workoutController));

// Rotas do Aluno (exigem vínculo ACTIVE)
router.get('/my-workouts', authenticateStudent, requireActiveStudent, workoutController.getMyWorkouts.bind(workoutController));
router.get('/my-logs', authenticateStudent, requireActiveStudent, workoutController.getMyLogs.bind(workoutController));
router.get('/streak-stats', authenticateStudent, requireActiveStudent, workoutController.getStreakStats.bind(workoutController));
router.get('/today', authenticateStudent, requireActiveStudent, workoutController.getTodayWorkout.bind(workoutController));
router.post('/log/:workoutId', authenticateStudent, requireActiveStudent, workoutController.logWorkout.bind(workoutController));

// Personal: atividades recentes (conclusões de treino dos alunos)
router.get('/recent-logs', authenticatePersonal, workoutController.getRecentLogs.bind(workoutController));

export { router as workoutRoutes };
