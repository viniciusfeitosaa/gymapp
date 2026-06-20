import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { sendPushToTokens } from './push.service';

export const NOTIFICATION_TYPES = {
  WORKOUT_COMPLETED: 'WORKOUT_COMPLETED',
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
