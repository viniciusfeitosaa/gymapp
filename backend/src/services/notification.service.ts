import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { sendPushToTokens } from './push.service';

export const NOTIFICATION_TYPES = {
  WORKOUT_COMPLETED: 'WORKOUT_COMPLETED',
  WORKOUT_PROGRAM_EXPIRED: 'WORKOUT_PROGRAM_EXPIRED',
  STUDENT_MEDICAL_UPDATE: 'STUDENT_MEDICAL_UPDATE',
} as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

type RecipientType = 'personal' | 'student';

function stringifyData(data?: Record<string, unknown>): Record<string, string> | undefined {
  if (!data) return undefined;
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, value == null ? '' : String(value)])
  );
}

export async function createAndSend(params: {
  recipientId: string;
  recipientType: RecipientType;
  type: NotificationType | string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}) {
  const notification = await prisma.notification.create({
    data: {
      recipientId: params.recipientId,
      recipientType: params.recipientType,
      type: params.type,
      title: params.title,
      body: params.body,
      data: params.data ? (params.data as Prisma.InputJsonValue) : undefined,
    },
  });

  const devices = await prisma.pushDevice.findMany({
    where: {
      userId: params.recipientId,
      userType: params.recipientType,
    },
  });

  if (devices.length === 0) {
    return notification;
  }

  const dataPayload: Record<string, string> = {
    type: params.type,
    notificationId: notification.id,
    ...stringifyData(params.data),
  };

  try {
    const { successCount, invalidTokens } = await sendPushToTokens(
      devices.map((device) => device.token),
      params.title,
      params.body,
      dataPayload
    );

    if (invalidTokens.length > 0) {
      await prisma.pushDevice.deleteMany({
        where: { token: { in: invalidTokens } },
      });
    }

    if (successCount > 0) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { pushSent: true },
      });
    }
  } catch (error) {
    console.error('[Notification] Falha ao enviar push:', error);
  }

  return notification;
}

export async function notifyWorkoutCompleted(params: {
  personalId: string;
  studentName: string;
  workoutName: string;
  workoutLogId: string;
  studentId: string;
}) {
  const title = 'Treino concluído';
  const body = `${params.studentName} completou "${params.workoutName}"`;

  return createAndSend({
    recipientId: params.personalId,
    recipientType: 'personal',
    type: NOTIFICATION_TYPES.WORKOUT_COMPLETED,
    title,
    body,
    data: {
      studentId: params.studentId,
      workoutLogId: params.workoutLogId,
      workoutName: params.workoutName,
      studentName: params.studentName,
    },
  });
}

export function notifyWorkoutCompletedAsync(params: Parameters<typeof notifyWorkoutCompleted>[0]) {
  void notifyWorkoutCompleted(params).catch((error) => {
    console.error('[Notification] notifyWorkoutCompleted failed:', error);
  });
}

export async function notifyWorkoutProgramExpired(params: {
  personalId: string;
  studentId: string;
  studentName: string;
  endDateLabel: string;
}) {
  const title = 'Programa de treino encerrado';
  const body = `${params.studentName} — ajuste pendente (fim em ${params.endDateLabel})`;

  return createAndSend({
    recipientId: params.personalId,
    recipientType: 'personal',
    type: NOTIFICATION_TYPES.WORKOUT_PROGRAM_EXPIRED,
    title,
    body,
    data: {
      studentId: params.studentId,
      studentName: params.studentName,
      endDateLabel: params.endDateLabel,
    },
  });
}

export function notifyWorkoutProgramExpiredAsync(
  params: Parameters<typeof notifyWorkoutProgramExpired>[0]
) {
  void notifyWorkoutProgramExpired(params).catch((error) => {
    console.error('[Notification] notifyWorkoutProgramExpired failed:', error);
  });
}

export async function notifyStudentMedicalUpdate(params: {
  personalId: string;
  studentId: string;
  studentName: string;
  hasReport: boolean;
  conditionNote?: string | null;
}) {
  const title = 'Condição médica do aluno';
  const notePreview = params.conditionNote?.trim();
  const body = params.hasReport
    ? notePreview
      ? `${params.studentName} enviou um laudo: ${notePreview.slice(0, 120)}${notePreview.length > 120 ? '…' : ''}`
      : `${params.studentName} enviou um laudo médico. Revise para adaptar o treino.`
    : notePreview
      ? `${params.studentName} informou: ${notePreview.slice(0, 140)}${notePreview.length > 140 ? '…' : ''}`
      : `${params.studentName} atualizou informações médicas.`;

  return createAndSend({
    recipientId: params.personalId,
    recipientType: 'personal',
    type: NOTIFICATION_TYPES.STUDENT_MEDICAL_UPDATE,
    title,
    body,
    data: {
      studentId: params.studentId,
      studentName: params.studentName,
      hasReport: params.hasReport,
    },
  });
}

export function notifyStudentMedicalUpdateAsync(
  params: Parameters<typeof notifyStudentMedicalUpdate>[0]
) {
  void notifyStudentMedicalUpdate(params).catch((error) => {
    console.error('[Notification] notifyStudentMedicalUpdate failed:', error);
  });
}
