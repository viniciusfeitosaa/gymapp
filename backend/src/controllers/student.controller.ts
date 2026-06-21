import { Response } from 'express';
import { prisma } from '../config/database';
import { AuthRequest } from '../middlewares/auth.middleware';
import { z } from 'zod';
import {
  clearWorkoutProgramPendingFields,
  processExpiredWorkoutPrograms,
  shouldClearPendingAfterProgramUpdate,
} from '../services/workoutProgram.service';
import { notifyStudentMedicalUpdateAsync } from '../services/notification.service';
import {
  deleteMedicalReportFile,
  saveMedicalReport,
} from '../utils/medicalReport';

const DELETE_CONFIRMATION = 'EXCLUIR';

const deleteMyAccountSchema = z.object({
  accessCode: z.string().length(5, 'Código deve ter 5 caracteres'),
  confirmation: z.literal(DELETE_CONFIRMATION, {
    errorMap: () => ({ message: `Digite ${DELETE_CONFIRMATION} para confirmar` }),
  }),
});

const paymentDueDaySchema = z
  .number()
  .int('Dia de pagamento deve ser um número inteiro')
  .min(1, 'Dia de pagamento deve ser entre 1 e 31')
  .max(31, 'Dia de pagamento deve ser entre 1 e 31');

const bodyMeasureSchema = z.number().min(0, 'Medida inválida').optional();

const createStudentSchema = z.object({
  name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres'),
  phone: z.string().optional(),
  email: z.string().email('Email inválido').optional(),
  birthDate: z.string().optional(),
  weight: bodyMeasureSchema,
  height: bodyMeasureSchema,
  bodyFatPercent: z.number().min(0).max(100, '% de gordura inválido').optional(),
  muscleMassPercent: z.number().min(0).max(100, '% de massa muscular inválido').optional(),
  chestCm: bodyMeasureSchema,
  waistCm: bodyMeasureSchema,
  hipCm: bodyMeasureSchema,
  rightArmCm: bodyMeasureSchema,
  leftArmCm: bodyMeasureSchema,
  rightThighCm: bodyMeasureSchema,
  leftThighCm: bodyMeasureSchema,
  rightCalfCm: bodyMeasureSchema,
  leftCalfCm: bodyMeasureSchema,
  trainingDays: z.array(z.string()).optional(),
  paymentDueDay: paymentDueDaySchema.optional().nullable(),
  workoutProgramStartDate: z.string().optional().nullable(),
  workoutProgramEndDate: z.string().optional().nullable(),
});

const updateStudentSchema = z.object({
  name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres').optional(),
  phone: z.string().optional().nullable(),
  email: z.string().email('Email inválido').optional().nullable(),
  birthDate: z.string().optional().nullable(),
  weight: bodyMeasureSchema.nullable(),
  height: bodyMeasureSchema.nullable(),
  bodyFatPercent: z.number().min(0).max(100).optional().nullable(),
  muscleMassPercent: z.number().min(0).max(100).optional().nullable(),
  chestCm: bodyMeasureSchema.nullable(),
  waistCm: bodyMeasureSchema.nullable(),
  hipCm: bodyMeasureSchema.nullable(),
  rightArmCm: bodyMeasureSchema.nullable(),
  leftArmCm: bodyMeasureSchema.nullable(),
  rightThighCm: bodyMeasureSchema.nullable(),
  leftThighCm: bodyMeasureSchema.nullable(),
  rightCalfCm: bodyMeasureSchema.nullable(),
  leftCalfCm: bodyMeasureSchema.nullable(),
  trainingDays: z.array(z.string()).optional(),
  paymentDueDay: paymentDueDaySchema.optional().nullable(),
  workoutProgramStartDate: z.string().optional().nullable(),
  workoutProgramEndDate: z.string().optional().nullable(),
}).refine(
  (data) => {
    if (data.workoutProgramStartDate && data.workoutProgramEndDate) {
      return new Date(data.workoutProgramEndDate) >= new Date(data.workoutProgramStartDate);
    }
    return true;
  },
  { message: 'Data de fim deve ser igual ou posterior à data de início', path: ['workoutProgramEndDate'] }
);

const trainingBlockSchema = z.object({
  isTrainingBlocked: z.boolean(),
});

const updateMyProfileSchema = z.object({
  name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres').optional(),
  phone: z.string().optional().nullable(),
  email: z.string().email('Email inválido').optional().nullable(),
  birthDate: z.string().optional().nullable(),
  weight: bodyMeasureSchema.nullable(),
  height: bodyMeasureSchema.nullable(),
  medicalConditionNote: z.string().max(2000, 'Texto muito longo').optional().nullable(),
});

const uploadMedicalReportSchema = z.object({
  file: z.string().min(1, 'Arquivo obrigatório'),
  medicalConditionNote: z.string().max(2000, 'Texto muito longo').optional().nullable(),
});

// Letras maiúsculas A–Z (26). Código: 4 números + 1 letra → 10⁴ × 26 × 5 pos = 1.300.000 combinações
const UPPERCASE_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export class StudentController {
  // Gerar código único: 4 números + 1 letra maiúscula (posição aleatória)
  private async generateUniqueCode(): Promise<string> {
    let code: string;
    let exists = true;

    while (exists) {
      const digits = Math.floor(Math.random() * 10000).toString().padStart(4, '0'); // 0000–9999
      const letter = UPPERCASE_LETTERS[Math.floor(Math.random() * UPPERCASE_LETTERS.length)];
      const pos = Math.floor(Math.random() * 5); // 0 a 4: posição da letra
      code = digits.slice(0, pos) + letter + digits.slice(pos);
      const student = await prisma.student.findUnique({ where: { accessCode: code } });
      exists = !!student;
    }

    return code!;
  }

  // Criar aluno (Personal) — bloqueado se atingir limite do plano (não assinante = 1 aluno)
  async createStudent(req: AuthRequest, res: Response) {
    try {
      const data = createStudentSchema.parse(req.body);
      const personalId = req.userId!;

      let maxStudentsAllowed = 2;
      try {
        const personal = await prisma.personalTrainer.findUnique({
          where: { id: personalId },
          select: { maxStudentsAllowed: true },
        });
        if (personal?.maxStudentsAllowed != null) maxStudentsAllowed = personal.maxStudentsAllowed;
      } catch {
        // Coluna maxStudentsAllowed pode não existir se a migration ainda não foi aplicada
      }

      const currentCount = await prisma.student.count({
        where: { personalTrainerId: personalId },
      });
      if (currentCount >= maxStudentsAllowed) {
        return res.status(403).json({
          error: 'Limite de alunos do plano gratuito atingido. Assine para cadastrar mais alunos.',
          code: 'SUBSCRIPTION_LIMIT',
          maxStudentsAllowed,
        });
      }

      const student = await prisma.student.create({
        data: {
          name: data.name,
          phone: data.phone,
          email: data.email,
          birthDate: data.birthDate ? new Date(data.birthDate) : undefined,
          weight: data.weight,
          height: data.height,
          bodyFatPercent: data.bodyFatPercent,
          muscleMassPercent: data.muscleMassPercent,
          chestCm: data.chestCm,
          waistCm: data.waistCm,
          hipCm: data.hipCm,
          rightArmCm: data.rightArmCm,
          leftArmCm: data.leftArmCm,
          rightThighCm: data.rightThighCm,
          leftThighCm: data.leftThighCm,
          rightCalfCm: data.rightCalfCm,
          leftCalfCm: data.leftCalfCm,
          trainingDays: data.trainingDays || [],
          paymentDueDay: data.paymentDueDay ?? undefined,
          accessCode: await this.generateUniqueCode(),
          personalTrainerId: personalId,
        },
      });

      res.status(201).json(student);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Create student error:', error);
      res.status(500).json({ error: 'Erro ao cadastrar aluno' });
    }
  }

  // Listar alunos do Personal (inclui info de assinatura para o frontend)
  async getStudents(req: AuthRequest, res: Response) {
    try {
      const personalId = req.userId!;

      await processExpiredWorkoutPrograms(personalId);

      const students = await prisma.student.findMany({
        where: { personalTrainerId: personalId },
        orderBy: { createdAt: 'desc' },
      });

      let maxAllowed = 2;
      try {
        const personal = await prisma.personalTrainer.findUnique({
          where: { id: personalId },
          select: { maxStudentsAllowed: true },
        });
        if (personal?.maxStudentsAllowed != null) maxAllowed = personal.maxStudentsAllowed;
      } catch {
        // Coluna maxStudentsAllowed pode não existir se a migration ainda não foi aplicada
      }

      const atLimit = students.length >= maxAllowed;

      res.json({
        students,
        subscription: {
          maxStudentsAllowed: maxAllowed,
          currentCount: students.length,
          atLimit,
          canAddMore: !atLimit,
        },
      });
    } catch (error) {
      console.error('Get students error:', error);
      res.status(500).json({ error: 'Erro ao buscar alunos' });
    }
  }

  // Buscar aluno por ID
  async getStudentById(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      const personalId = req.userId!;

      const student = await prisma.student.findFirst({
        where: {
          id,
          personalTrainerId: personalId,
        },
        include: {
          workouts: {
            include: {
              exercises: true,
            },
          },
          progressRecords: {
            orderBy: { date: 'desc' },
            take: 10,
          },
        },
      });

      if (!student) {
        return res.status(404).json({ error: 'Aluno não encontrado' });
      }

      res.json({ student });
    } catch (error) {
      console.error('Get student error:', error);
      res.status(500).json({ error: 'Erro ao buscar aluno' });
    }
  }

  // Atualizar aluno
  async updateStudent(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      const personalId = req.userId!;

      // Verificar se aluno pertence ao Personal
      const student = await prisma.student.findFirst({
        where: { id, personalTrainerId: personalId },
      });

      if (!student) {
        return res.status(404).json({ error: 'Aluno não encontrado' });
      }

      const data = updateStudentSchema.parse(req.body);
      const {
        birthDate,
        workoutProgramStartDate,
        workoutProgramEndDate,
        ...rest
      } = data;

      const newStart =
        workoutProgramStartDate !== undefined
          ? workoutProgramStartDate
            ? new Date(workoutProgramStartDate)
            : null
          : student.workoutProgramStartDate;
      const newEnd =
        workoutProgramEndDate !== undefined
          ? workoutProgramEndDate
            ? new Date(workoutProgramEndDate)
            : null
          : student.workoutProgramEndDate;

      const pendingUpdate =
        workoutProgramStartDate !== undefined || workoutProgramEndDate !== undefined
          ? shouldClearPendingAfterProgramUpdate(newStart, newEnd)
            ? clearWorkoutProgramPendingFields()
            : {}
          : {};

      const updatedStudent = await prisma.student.update({
        where: { id },
        data: {
          ...rest,
          ...pendingUpdate,
          birthDate: birthDate !== undefined ? (birthDate ? new Date(birthDate) : null) : undefined,
          workoutProgramStartDate:
            workoutProgramStartDate !== undefined ? newStart : undefined,
          workoutProgramEndDate:
            workoutProgramEndDate !== undefined ? newEnd : undefined,
        },
      });

      res.json({
        message: 'Aluno atualizado com sucesso!',
        student: updatedStudent,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Update student error:', error);
      res.status(500).json({ error: 'Erro ao atualizar aluno' });
    }
  }

  // Reiniciar ficha de treinos (remove treinos e limpa período)
  async resetWorkoutProgram(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      const personalId = req.userId!;

      const student = await prisma.student.findFirst({
        where: { id, personalTrainerId: personalId },
      });

      if (!student) {
        return res.status(404).json({ error: 'Aluno não encontrado' });
      }

      await prisma.workout.deleteMany({ where: { studentId: id } });

      const updatedStudent = await prisma.student.update({
        where: { id },
        data: {
          workoutProgramStartDate: null,
          workoutProgramEndDate: null,
          ...clearWorkoutProgramPendingFields(),
        },
      });

      res.json({
        message: 'Ficha de treinos reiniciada. Defina um novo período e crie os treinos.',
        student: updatedStudent,
      });
    } catch (error) {
      console.error('Reset workout program error:', error);
      res.status(500).json({ error: 'Erro ao reiniciar ficha de treinos' });
    }
  }

  // Bloquear / desbloquear treinos do aluno
  async setTrainingBlock(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      const personalId = req.userId!;
      const { isTrainingBlocked } = trainingBlockSchema.parse(req.body);

      const student = await prisma.student.findFirst({
        where: { id, personalTrainerId: personalId },
      });

      if (!student) {
        return res.status(404).json({ error: 'Aluno não encontrado' });
      }

      const updatedStudent = await prisma.student.update({
        where: { id },
        data: { isTrainingBlocked },
      });

      res.json({
        message: isTrainingBlocked
          ? 'Treinos bloqueados para este aluno.'
          : 'Treinos liberados para este aluno.',
        student: updatedStudent,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Set training block error:', error);
      res.status(500).json({ error: 'Erro ao atualizar bloqueio' });
    }
  }

  // Deletar aluno
  async deleteStudent(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      const personalId = req.userId!;

      // Verificar se aluno pertence ao Personal
      const student = await prisma.student.findFirst({
        where: { id, personalTrainerId: personalId },
      });

      if (!student) {
        return res.status(404).json({ error: 'Aluno não encontrado' });
      }

      await prisma.student.delete({ where: { id } });

      res.json({ message: 'Aluno deletado com sucesso!' });
    } catch (error) {
      console.error('Delete student error:', error);
      res.status(500).json({ error: 'Erro ao deletar aluno' });
    }
  }

  // Gerar novo código de acesso
  async generateAccessCode(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      const personalId = req.userId!;

      // Verificar se aluno pertence ao Personal
      const student = await prisma.student.findFirst({
        where: { id, personalTrainerId: personalId },
      });

      if (!student) {
        return res.status(404).json({ error: 'Aluno não encontrado' });
      }

      const newCode = await this.generateUniqueCode();

      const updatedStudent = await prisma.student.update({
        where: { id },
        data: { accessCode: newCode },
      });

      res.json({
        message: 'Código gerado com sucesso!',
        accessCode: updatedStudent.accessCode,
      });
    } catch (error) {
      console.error('Generate code error:', error);
      res.status(500).json({ error: 'Erro ao gerar código' });
    }
  }

  // Aluno ver seu próprio perfil
  async getMyProfile(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;

      const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
          personalTrainer: {
            select: {
              id: true,
              name: true,
              phone: true,
              email: true,
              logoUrl: true,
              brandPrimaryColor: true,
              brandSecondaryColor: true,
            },
          },
          progressRecords: {
            orderBy: { date: 'desc' },
            take: 10,
          },
        },
      });

      if (!student) {
        return res.status(404).json({ error: 'Perfil não encontrado' });
      }

      res.json({ student });
    } catch (error) {
      console.error('Get profile error:', error);
      res.status(500).json({ error: 'Erro ao buscar perfil' });
    }
  }

  async updateMyProfile(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;
      const data = updateMyProfileSchema.parse(req.body);

      const existing = await prisma.student.findUnique({
        where: { id: studentId },
        select: {
          id: true,
          name: true,
          personalTrainerId: true,
          medicalConditionNote: true,
          medicalReportUrl: true,
        },
      });

      if (!existing) {
        return res.status(404).json({ error: 'Perfil não encontrado' });
      }

      const { birthDate, ...rest } = data;
      const updatedStudent = await prisma.student.update({
        where: { id: studentId },
        data: {
          ...rest,
          birthDate: birthDate !== undefined ? (birthDate ? new Date(birthDate) : null) : undefined,
        },
        include: {
          personalTrainer: {
            select: {
              id: true,
              name: true,
              phone: true,
              email: true,
              logoUrl: true,
              brandPrimaryColor: true,
              brandSecondaryColor: true,
            },
          },
        },
      });

      const noteChanged =
        data.medicalConditionNote !== undefined &&
        (data.medicalConditionNote?.trim() || '') !== (existing.medicalConditionNote?.trim() || '');

      if (noteChanged && (data.medicalConditionNote?.trim() || existing.medicalReportUrl)) {
        notifyStudentMedicalUpdateAsync({
          personalId: existing.personalTrainerId,
          studentId: existing.id,
          studentName: updatedStudent.name,
          hasReport: Boolean(existing.medicalReportUrl),
          conditionNote: data.medicalConditionNote,
        });
      }

      res.json({
        message: 'Perfil atualizado com sucesso!',
        student: updatedStudent,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Update my profile error:', error);
      res.status(500).json({ error: 'Erro ao atualizar perfil' });
    }
  }

  async uploadMyMedicalReport(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;
      const { file, medicalConditionNote } = uploadMedicalReportSchema.parse(req.body);

      const existing = await prisma.student.findUnique({
        where: { id: studentId },
        select: {
          id: true,
          name: true,
          personalTrainerId: true,
          medicalReportUrl: true,
          medicalConditionNote: true,
        },
      });

      if (!existing) {
        return res.status(404).json({ error: 'Perfil não encontrado' });
      }

      const newUrl = await saveMedicalReport(studentId, file);
      await deleteMedicalReportFile(existing.medicalReportUrl);

      const updatedStudent = await prisma.student.update({
        where: { id: studentId },
        data: {
          medicalReportUrl: newUrl,
          medicalReportUpdatedAt: new Date(),
          ...(medicalConditionNote !== undefined
            ? { medicalConditionNote: medicalConditionNote?.trim() || null }
            : {}),
        },
        include: {
          personalTrainer: {
            select: {
              id: true,
              name: true,
              phone: true,
              email: true,
              logoUrl: true,
              brandPrimaryColor: true,
              brandSecondaryColor: true,
            },
          },
        },
      });

      notifyStudentMedicalUpdateAsync({
        personalId: existing.personalTrainerId,
        studentId: existing.id,
        studentName: updatedStudent.name,
        hasReport: true,
        conditionNote:
          medicalConditionNote !== undefined
            ? medicalConditionNote
            : updatedStudent.medicalConditionNote,
      });

      res.json({
        message: 'Laudo enviado com sucesso!',
        student: updatedStudent,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      if (error instanceof Error && error.message) {
        return res.status(400).json({ error: error.message });
      }
      console.error('Upload medical report error:', error);
      res.status(500).json({ error: 'Erro ao enviar laudo' });
    }
  }

  async deleteMyMedicalReport(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;

      const existing = await prisma.student.findUnique({
        where: { id: studentId },
        select: {
          id: true,
          medicalReportUrl: true,
        },
      });

      if (!existing) {
        return res.status(404).json({ error: 'Perfil não encontrado' });
      }

      if (!existing.medicalReportUrl) {
        return res.status(404).json({ error: 'Nenhum laudo encontrado' });
      }

      await deleteMedicalReportFile(existing.medicalReportUrl);

      const updatedStudent = await prisma.student.update({
        where: { id: studentId },
        data: {
          medicalReportUrl: null,
          medicalReportUpdatedAt: null,
        },
        include: {
          personalTrainer: {
            select: {
              id: true,
              name: true,
              phone: true,
              email: true,
              logoUrl: true,
              brandPrimaryColor: true,
              brandSecondaryColor: true,
            },
          },
        },
      });

      res.json({
        message: 'Laudo excluído com sucesso!',
        student: updatedStudent,
      });
    } catch (error) {
      console.error('Delete medical report error:', error);
      res.status(500).json({ error: 'Erro ao excluir laudo' });
    }
  }

  async deleteMyAccount(req: AuthRequest, res: Response) {
    try {
      const studentId = req.userId!;
      const { accessCode } = deleteMyAccountSchema.parse(req.body);

      const student = await prisma.student.findUnique({
        where: { id: studentId },
        select: { id: true, accessCode: true },
      });

      if (!student) {
        return res.status(404).json({ error: 'Conta não encontrada' });
      }

      if (student.accessCode !== accessCode.toUpperCase()) {
        return res.status(401).json({ error: 'Código de acesso incorreto' });
      }

      await prisma.student.delete({ where: { id: studentId } });

      res.json({ message: 'Conta excluída com sucesso' });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0].message });
      }
      console.error('Delete student account error:', error);
      res.status(500).json({ error: 'Erro ao excluir conta' });
    }
  }
}
