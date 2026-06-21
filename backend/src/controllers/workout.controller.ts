import { Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { AuthRequest } from '../middlewares/auth.middleware';
import { assertStudentCanAccessTraining, TrainingBlockedError } from '../utils/studentAccess';
import { saveExerciseImage } from '../utils/exerciseImage';
import { notifyWorkoutCompletedAsync } from '../services/notification.service';

const uploadExerciseImageSchema = z.object({
  image: z.string().min(1, 'Imagem é obrigatória'),
});

function handleTrainingBlocked(res: Response, error: unknown) {
  if (error instanceof TrainingBlockedError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  return null;
}

const DEFAULT_WORKOUT_SECTION_ORDER = ['STRETCHING', 'AEROBIC', 'STRENGTH'];
const VALID_WORKOUT_SECTIONS = new Set(DEFAULT_WORKOUT_SECTION_ORDER);

function normalizeWorkoutSectionOrder(order: unknown): string[] {
  const parsed = Array.isArray(order)
    ? order.filter((value): value is string => typeof value === 'string' && VALID_WORKOUT_SECTIONS.has(value))
    : [];
  const unique = parsed.filter((value, index) => parsed.indexOf(value) === index);
  return [...unique, ...DEFAULT_WORKOUT_SECTION_ORDER.filter((value) => !unique.includes(value))];
}

const DAYS_OF_WEEK = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const APP_TIMEZONE = process.env.APP_TIMEZONE || 'America/Sao_Paulo';
const WEEKDAY_BY_ENGLISH_NAME: Record<string, string> = {
  sunday: 'SUNDAY',
  monday: 'MONDAY',
  tuesday: 'TUESDAY',
  wednesday: 'WEDNESDAY',
  thursday: 'THURSDAY',
  friday: 'FRIDAY',
  saturday: 'SATURDAY',
};

const IMAGE_STOP_WORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'para', 'com', 'a', 'o', 'as', 'os',
  'como', 'fazer', 'execucao', 'execucao', 'correta', 'academia', 'exercicio', 'treino',
]);

const EXERCISE_QUERY_ALIASES: Array<{ match: RegExp; alias: string }> = [
  { match: /\bsupino\b/i, alias: 'bench press chest press' },
  { match: /\bagachamento\b/i, alias: 'squat barbell squat' },
  { match: /\blevantamento\s*terra\b/i, alias: 'deadlift' },
  { match: /\bremada\b/i, alias: 'row seated row bent over row' },
  { match: /\bpuxada\b|\bpulldown\b/i, alias: 'lat pulldown' },
  { match: /\bdesenvolvimento\b|\bombr(o|os)\b/i, alias: 'shoulder press overhead press' },
  { match: /\brosca\b/i, alias: 'biceps curl' },
  { match: /\btriceps\b|\btr[íi]ceps\b/i, alias: 'triceps extension pushdown' },
  { match: /\bafundo\b|\bpassada\b/i, alias: 'lunge' },
  { match: /\bleg\s*press\b/i, alias: 'leg press machine' },
  { match: /\bcadeira\s*extensora\b/i, alias: 'leg extension machine' },
  { match: /\bcadeira\s*flexora\b/i, alias: 'leg curl machine' },
  { match: /\belevacao\s*pelvica\b|\bhip\s*thrust\b/i, alias: 'hip thrust glute bridge' },
  { match: /\bpanturrilha\b/i, alias: 'calf raise' },
  { match: /\bcrucifixo\b/i, alias: 'chest fly dumbbell fly' },
];

const normalizeText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const tokenize = (value: string) =>
  normalizeText(value)
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token && token.length > 2 && !IMAGE_STOP_WORDS.has(token));

const buildImageQuery = (rawQuery: string) => {
  const base = rawQuery.replace(/[–—]/g, '-').trim();
  const aliases = EXERCISE_QUERY_ALIASES
    .filter((item) => item.match.test(base))
    .map((item) => item.alias);
  return [base, ...aliases, 'gym exercise form'].join(' ');
};

const scoreImageRelevance = (title: string, author: string | undefined, rawQuery: string) => {
  const queryTokens = tokenize(rawQuery);
  if (queryTokens.length === 0) return 0;

  const haystack = normalizeText(`${title} ${author || ''}`);
  let score = 0;
  for (const token of queryTokens) {
    if (haystack.includes(token)) score += token.length > 5 ? 3 : 2;
  }
  return score;
};

export class WorkoutController {
  async uploadExerciseImage(req: AuthRequest, res: Response) {
    try {
      const { image } = uploadExerciseImageSchema.parse(req.body);
      const imageUrl = await saveExerciseImage(image);
      res.json({ imageUrl });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      if (error instanceof Error && error.message) {
        return res.status(400).json({ error: error.message });
      }
      console.error('Upload exercise image error:', error);
      res.status(500).json({ error: 'Erro ao enviar imagem do exercício' });
    }
  }

  // Buscar sugestões de imagens por termo (Pexels com fallback Wikimedia Commons)
  async getImageSuggestions(req: AuthRequest, res: Response) {
    try {
      const rawQuery = String(req.query.q || '').trim();
      const maxResults = Math.min(12, Math.max(1, Number(req.query.maxResults) || 8));

      if (!rawQuery) {
        return res.status(400).json({ error: 'Parâmetro q é obrigatório' });
      }

      const pexelsApiKey = process.env.PEXELS_API_KEY;
      const expandedQuery = buildImageQuery(rawQuery);

      // 1) Preferência: Pexels (uso comercial-friendly) se houver chave
      if (pexelsApiKey) {
        const params = new URLSearchParams({
          query: expandedQuery,
          per_page: String(Math.min(30, maxResults * 3)),
          orientation: 'landscape',
          size: 'medium',
        });

        const response = await fetch(`https://api.pexels.com/v1/search?${params.toString()}`, {
          headers: {
            Authorization: pexelsApiKey,
          },
        });

        if (response.ok) {
          const data = await response.json() as any;
          const images = (data.photos || [])
            .map((p: any) => ({
              id: String(p.id),
              title: String(p.alt || 'Imagem de exercício'),
              imageUrl: String(p?.src?.large2x || p?.src?.large || p?.src?.original || ''),
              thumbUrl: String(p?.src?.medium || p?.src?.small || ''),
              source: 'pexels',
              author: String(p?.photographer || 'Pexels'),
              score: scoreImageRelevance(String(p.alt || ''), String(p?.photographer || ''), rawQuery),
            }))
            .filter((i: any) => i.imageUrl && i.thumbUrl)
            .sort((a: any, b: any) => b.score - a.score)
            .slice(0, maxResults)
            .map(({ score, ...item }: any) => item);

          return res.json({ images });
        }
      }

      // 2) Fallback sem chave: Wikimedia Commons
      const wikiParams = new URLSearchParams({
        action: 'query',
        generator: 'search',
        gsrsearch: `${expandedQuery}`,
        gsrnamespace: '6', // File namespace
        gsrlimit: String(Math.min(30, maxResults * 3)),
        prop: 'imageinfo',
        iiprop: 'url',
        iiurlwidth: '640',
        format: 'json',
      });

      const wikiResponse = await fetch(`https://commons.wikimedia.org/w/api.php?${wikiParams.toString()}`);
      if (!wikiResponse.ok) {
        const text = await wikiResponse.text();
        return res.status(wikiResponse.status).json({
          error: 'Falha ao buscar imagens',
          details: text,
        });
      }

      const wikiData = await wikiResponse.json() as any;
      const pages = Object.values(wikiData?.query?.pages || {}) as any[];
      const images = pages
        .map((page: any) => {
          const info = page?.imageinfo?.[0];
          const title = String(page.title || 'Imagem');
          return {
            id: String(page.pageid),
            title,
            imageUrl: String(info?.url || ''),
            thumbUrl: String(info?.thumburl || info?.url || ''),
            source: 'wikimedia',
            author: 'Wikimedia Commons',
            score: scoreImageRelevance(title, 'Wikimedia Commons', rawQuery),
          };
        })
        .filter((i) => i.imageUrl && i.thumbUrl)
        .sort((a, b) => b.score - a.score)
        .slice(0, maxResults)
        .map(({ score, ...item }) => item);

      res.json({ images });
    } catch (error) {
      console.error('Get image suggestions error:', error);
      res.status(500).json({ error: 'Erro ao buscar sugestões de imagem' });
    }
  }

  // Buscar sugestões de vídeos no YouTube (API v3)
  async getYoutubeSuggestions(req: AuthRequest, res: Response) {
    try {
      const apiKey = process.env.YOUTUBE_API_KEY;
      const rawQuery = String(req.query.q || '').trim();
      const maxResults = Math.min(10, Math.max(1, Number(req.query.maxResults) || 8));

      if (!rawQuery) {
        return res.status(400).json({ error: 'Parâmetro q é obrigatório' });
      }

      if (!apiKey) {
        return res.status(503).json({
          error: 'YOUTUBE_API_KEY não configurada no servidor',
        });
      }

      const q = `${rawQuery} como fazer academia`;
      const params = new URLSearchParams({
        key: apiKey,
        part: 'snippet',
        q,
        type: 'video',
        maxResults: String(maxResults),
        videoEmbeddable: 'true',
        safeSearch: 'moderate',
        relevanceLanguage: 'pt',
      });

      const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`);
      if (!response.ok) {
        const text = await response.text();
        return res.status(response.status).json({
          error: 'Falha ao consultar YouTube API',
          details: text,
        });
      }

      const data = await response.json() as any;
      const videos = (data.items || []).map((item: any) => {
        const videoId = item?.id?.videoId;
        const snippet = item?.snippet || {};
        return {
          id: videoId,
          title: snippet.title || 'Vídeo',
          channelTitle: snippet.channelTitle || 'Canal',
          thumbnailUrl:
            snippet?.thumbnails?.medium?.url ||
            snippet?.thumbnails?.high?.url ||
            snippet?.thumbnails?.default?.url ||
            '',
          watchUrl: videoId ? `https://www.youtube.com/watch?v=${videoId}` : '',
          embedUrl: videoId ? `https://www.youtube.com/embed/${videoId}` : '',
        };
      }).filter((v: any) => v.id);

      res.json({ videos });
    } catch (error) {
      console.error('Get YouTube suggestions error:', error);
      res.status(500).json({ error: 'Erro ao buscar sugestões de vídeo' });
    }
  }

  // Criar treino (Personal)
  async createWorkout(req: AuthRequest, res: Response) {
    try {
      const personalId = req.userId!;
      const { studentId, name, dayOfWeek, description, exercises, sectionOrder } = req.body;

      const student = await prisma.student.findFirst({
        where: { id: studentId, personalTrainerId: personalId },
      });
      if (!student) {
        return res.status(404).json({ error: 'Aluno não encontrado' });
      }

      const workout = await prisma.workout.create({
        data: {
          studentId,
          name,
          dayOfWeek,
          description: description || null,
          sectionOrder: normalizeWorkoutSectionOrder(sectionOrder),
          exercises: exercises?.length
            ? {
                create: exercises.map((ex: any, i: number) => ({
                  name: ex.name,
                  sets: ex.sets,
                  reps: ex.reps,
                  rest: ex.rest || null,
                  weight: ex.weight || null,
                  notes: ex.notes || null,
                  videoUrl: ex.videoUrl || null,
                  imageUrl: ex.imageUrl || null,
                  order: ex.order ?? i,
                  category: ex.category || 'STRENGTH',
                })),
              }
            : undefined,
        },
        include: {
          exercises: true,
        },
      });

      res.status(201).json(workout);
    } catch (error) {
      console.error('Create workout error:', error);
      res.status(500).json({ error: 'Erro ao criar treino' });
    }
  }

  // Buscar todos os treinos do Personal
  async getAllWorkouts(req: AuthRequest, res: Response) {
    try {
      const personalId = req.userId!;

      const workouts = await prisma.workout.findMany({
        where: {
          student: {
            personalTrainerId: personalId,
          },
        },
        include: {
          exercises: { orderBy: { order: 'asc' } },
          student: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      res.json(workouts);
    } catch (error) {
      console.error('Get all workouts error:', error);
      res.status(500).json({ error: 'Erro ao buscar treinos' });
    }
  }

  // Buscar treinos de um aluno (Personal)
  async getStudentWorkouts(req: AuthRequest, res: Response) {
    try {
      const personalId = req.userId!;
      const { studentId } = req.params;

      const student = await prisma.student.findFirst({
        where: { id: studentId, personalTrainerId: personalId },
      });
      if (!student) {
        return res.status(404).json({ error: 'Aluno não encontrado' });
      }

      const workouts = await prisma.workout.findMany({
        where: { studentId },
        include: {
          exercises: { orderBy: { order: 'asc' } },
        },
        orderBy: { dayOfWeek: 'asc' },
      });

      res.json(workouts);
    } catch (error) {
      console.error('Get student workouts error:', error);
      res.status(500).json({ error: 'Erro ao buscar treinos' });
    }
  }

  // Atualizar treino (Personal)
  async updateWorkout(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      const personalId = req.userId!;
      const { exercises, ...rest } = req.body;

      const workout = await prisma.workout.findFirst({
        where: {
          id,
          student: { personalTrainerId: personalId },
        },
      });

      if (!workout) {
        return res.status(404).json({ error: 'Treino não encontrado' });
      }

      const workoutData: {
        name?: string;
        dayOfWeek?: string;
        description?: string | null;
        studentId?: string;
        isActive?: boolean;
        sectionOrder?: string[];
      } = {};
      if (rest.name !== undefined) workoutData.name = String(rest.name);
      if (rest.dayOfWeek !== undefined) workoutData.dayOfWeek = String(rest.dayOfWeek);
      if (rest.description !== undefined) workoutData.description = rest.description === '' ? null : String(rest.description);
      if (rest.studentId !== undefined) workoutData.studentId = String(rest.studentId);
      if (rest.isActive !== undefined) workoutData.isActive = Boolean(rest.isActive);
      if (rest.sectionOrder !== undefined) workoutData.sectionOrder = normalizeWorkoutSectionOrder(rest.sectionOrder);

      const updatedWorkout = await prisma.$transaction(async (tx) => {
        if (Object.keys(workoutData).length > 0) {
          await tx.workout.update({
            where: { id },
            data: workoutData,
          });
        }

        if (exercises && Array.isArray(exercises)) {
          await tx.exercise.deleteMany({ where: { workoutId: id } });
          if (exercises.length > 0) {
            await tx.exercise.createMany({
              data: exercises.map((ex: any, i: number) => ({
                workoutId: id,
                name: String(ex.name ?? ''),
                sets: Math.max(1, Number(ex.sets) || 1),
                reps: String(ex.reps ?? ''),
                rest: ex.rest ? String(ex.rest) : null,
                weight: ex.weight ? String(ex.weight) : null,
                notes: ex.notes ? String(ex.notes) : null,
                videoUrl: ex.videoUrl ? String(ex.videoUrl) : null,
                imageUrl: ex.imageUrl ? String(ex.imageUrl) : null,
                order: Number(ex.order) >= 0 ? Number(ex.order) : i,
                category: ex.category ? String(ex.category) : 'STRENGTH',
              })),
            });
          }
        }

        return await tx.workout.findUnique({
          where: { id },
          include: { exercises: { orderBy: { order: 'asc' } } },
        });
      });

      res.json(updatedWorkout);
    } catch (error) {
      console.error('Update workout error:', error);
      res.status(500).json({ error: (error as Error)?.message || 'Erro ao atualizar treino' });
    }
  }

  // Excluir treino (Personal)
  async deleteWorkout(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      const personalId = req.userId!;

      const workout = await prisma.workout.findFirst({
        where: {
          id,
          student: { personalTrainerId: personalId },
        },
      });

      if (!workout) {
        return res.status(404).json({ error: 'Treino não encontrado' });
      }

      await prisma.workout.delete({ where: { id } });
      res.json({ message: 'Treino excluído com sucesso' });
    } catch (error) {
      console.error('Delete workout error:', error);
      res.status(500).json({ error: 'Erro ao excluir treino' });
    }
  }

  // Aluno: listar meus treinos
  async getMyWorkouts(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;
      await assertStudentCanAccessTraining(studentId);

      const workouts = await prisma.workout.findMany({
        where: { studentId },
        include: {
          exercises: { orderBy: { order: 'asc' } },
        },
        orderBy: { dayOfWeek: 'asc' },
      });

      res.json(workouts);
    } catch (error) {
      const blocked = handleTrainingBlocked(res, error);
      if (blocked) return blocked;
      console.error('Get my workouts error:', error);
      res.status(500).json({ error: 'Erro ao buscar treinos' });
    }
  }

  // Aluno: treino do dia
  async getTodayWorkout(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;
      await assertStudentCanAccessTraining(studentId);
      // Usa timezone configurável para evitar virada de dia antecipada em produção (ex.: servidor UTC).
      const weekdayInTimezone = new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        timeZone: APP_TIMEZONE,
      })
        .format(new Date())
        .toLowerCase();
      const dayOfWeek = WEEKDAY_BY_ENGLISH_NAME[weekdayInTimezone] || DAYS_OF_WEEK[new Date().getDay()];

      const workout = await prisma.workout.findFirst({
        where: {
          studentId,
          dayOfWeek,
          isActive: true,
        },
        include: {
          exercises: { orderBy: { order: 'asc' } },
        },
      });

      res.json(workout);
    } catch (error) {
      const blocked = handleTrainingBlocked(res, error);
      if (blocked) return blocked;
      console.error('Get today workout error:', error);
      res.status(500).json({ error: 'Erro ao buscar treino do dia' });
    }
  }

  // Aluno: listar meus logs de treino (para exibir selo "Concluído")
  async getMyLogs(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;
      await assertStudentCanAccessTraining(studentId);

      const logs = await prisma.workoutLog.findMany({
        where: { studentId, completed: true },
        include: {
          workout: { select: { id: true, name: true, dayOfWeek: true } },
        },
        orderBy: { date: 'desc' },
        take: 500,
      });

      res.json(logs);
    } catch (error) {
      const blocked = handleTrainingBlocked(res, error);
      if (blocked) return blocked;
      console.error('Get my logs error:', error);
      res.status(500).json({ error: 'Erro ao buscar registros' });
    }
  }

  // Aluno: estatísticas de ofensiva (streak) e pontos (estilo Duolingo)
  async getStreakStats(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;
      await assertStudentCanAccessTraining(studentId);

      const [logs, workouts] = await Promise.all([
        prisma.workoutLog.findMany({
          where: { studentId, completed: true },
          select: { date: true },
          orderBy: { date: 'desc' },
          take: 500,
        }),
        prisma.workout.findMany({
          where: { studentId, isActive: true },
          select: { dayOfWeek: true },
        }),
      ]);

      const toDateKey = (d: Date) => {
        const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
        return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      };
      const dateToWeekday = (d: Date) => d.getDay(); // 0=Dom, 1=Seg, ..., 6=Sab

      const datesSet = new Set(logs.map((l) => toDateKey(new Date(l.date))));
      const expectedWeekdays = new Set(
        workouts.map((w) => DAYS_OF_WEEK.indexOf(w.dayOfWeek)).filter((i) => i >= 0)
      );

      const POINTS_PER_WORKOUT = 50;
      const PENALTY_PER_MISSED = 15;
      const LOOKBACK_DAYS = 7;

      let missedLast7 = 0;
      const check = new Date();
      for (let i = 0; i < LOOKBACK_DAYS; i++) {
        const key = toDateKey(check);
        const weekday = dateToWeekday(check);
        if (expectedWeekdays.size > 0 && expectedWeekdays.has(weekday) && !datesSet.has(key)) missedLast7++;
        check.setDate(check.getDate() - 1);
      }

      const earned = logs.length * POINTS_PER_WORKOUT;
      const penalty = missedLast7 * PENALTY_PER_MISSED;
      const points = Math.max(0, earned - penalty);

      let now = new Date();
      const todayKey = toDateKey(now);
      const hasToday = datesSet.has(todayKey);
      let ref = new Date(now);
      if (!hasToday) ref.setDate(ref.getDate() - 1);
      let streak = 0;
      const refKey = toDateKey(ref);
      if (datesSet.has(refKey)) {
        let cur = new Date(ref);
        while (true) {
          const key = toDateKey(cur);
          if (!datesSet.has(key)) break;
          streak++;
          cur.setDate(cur.getDate() - 1);
          if (streak >= 500) break;
        }
      }

      res.json({ streak, points, totalWorkouts: logs.length, missedLast7 });
    } catch (error) {
      const blocked = handleTrainingBlocked(res, error);
      if (blocked) return blocked;
      console.error('Get streak stats error:', error);
      res.status(500).json({ error: 'Erro ao buscar estatísticas' });
    }
  }

  // Aluno: registrar treino realizado
  async logWorkout(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;
      await assertStudentCanAccessTraining(studentId);
      const { workoutId } = req.params;
      const { duration, notes } = req.body;

      const workout = await prisma.workout.findFirst({
        where: { id: workoutId, studentId },
        include: {
          student: {
            select: { name: true, personalTrainerId: true },
          },
        },
      });
      if (!workout) {
        return res.status(404).json({ error: 'Treino não encontrado' });
      }

      const log = await prisma.workoutLog.create({
        data: {
          studentId,
          workoutId,
          completed: true,
          duration: duration || null,
          notes: notes || null,
        },
      });

      notifyWorkoutCompletedAsync({
        personalId: workout.student.personalTrainerId,
        studentName: workout.student.name,
        workoutName: workout.name,
        workoutLogId: log.id,
        studentId,
      });

      res.status(201).json(log);
    } catch (error) {
      const blocked = handleTrainingBlocked(res, error);
      if (blocked) return blocked;
      console.error('Log workout error:', error);
      res.status(500).json({ error: 'Erro ao registrar treino' });
    }
  }

  // Personal: logs recentes dos alunos (últimas 24h por padrão; ?days=7 para gráfico)
  async getRecentLogs(req: AuthRequest, res: Response) {
    try {
      const personalId = req.userId!;
      const days = Math.min(30, Math.max(1, parseInt(String(req.query.days), 10) || 1));
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const logs = await prisma.workoutLog.findMany({
        where: {
          completed: true,
          date: { gte: since },
          student: { personalTrainerId: personalId },
        },
        include: {
          workout: { select: { id: true, name: true, dayOfWeek: true } },
          student: { select: { id: true, name: true } },
        },
        orderBy: { date: 'desc' },
        take: days === 1 ? 50 : 200,
      });

      res.json(logs);
    } catch (error) {
      console.error('Get recent logs error:', error);
      res.status(500).json({ error: 'Erro ao buscar atividades' });
    }
  }
}
