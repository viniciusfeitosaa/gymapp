import { prisma } from '../config/database';
import { notifyWorkoutProgramExpiredAsync } from './notification.service';

const TZ_BR = 'America/Sao_Paulo';

function toDateKeyBR(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ_BR,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function isProgramExpired(endDate: Date, reference = new Date()): boolean {
  return toDateKeyBR(endDate) < toDateKeyBR(reference);
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return toDateKeyBR(a) === toDateKeyBR(b);
}

function formatEndDateBR(endDate: Date): string {
  return endDate.toLocaleDateString('pt-BR', { timeZone: TZ_BR });
}

export function clearWorkoutProgramPendingFields() {
  return {
    workoutProgramAdjustmentPending: false,
    workoutProgramExpiryNotifiedEndDate: null,
  };
}

export function shouldClearPendingAfterProgramUpdate(
  startDate: Date | null | undefined,
  endDate: Date | null | undefined
): boolean {
  if (!endDate) return true;
  if (isProgramExpired(endDate)) return false;
  return true;
}

export async function processExpiredWorkoutPrograms(personalTrainerId?: string) {
  const now = new Date();
  const students = await prisma.student.findMany({
    where: {
      workoutProgramEndDate: { not: null },
      ...(personalTrainerId ? { personalTrainerId } : {}),
    },
    select: {
      id: true,
      name: true,
      personalTrainerId: true,
      workoutProgramEndDate: true,
      workoutProgramAdjustmentPending: true,
      workoutProgramExpiryNotifiedEndDate: true,
    },
  });

  let notifiedCount = 0;

  for (const student of students) {
    const endDate = student.workoutProgramEndDate!;
    if (!isProgramExpired(endDate, now)) continue;

    const alreadyNotifiedForThisEnd =
      student.workoutProgramExpiryNotifiedEndDate &&
      isSameCalendarDay(student.workoutProgramExpiryNotifiedEndDate, endDate);

    await prisma.student.update({
      where: { id: student.id },
      data: {
        workoutProgramAdjustmentPending: true,
        ...(alreadyNotifiedForThisEnd
          ? {}
          : { workoutProgramExpiryNotifiedEndDate: endDate }),
      },
    });

    if (!alreadyNotifiedForThisEnd) {
      notifyWorkoutProgramExpiredAsync({
        personalId: student.personalTrainerId,
        studentId: student.id,
        studentName: student.name,
        endDateLabel: formatEndDateBR(endDate),
      });
      notifiedCount += 1;
    }
  }

  return { processed: students.length, notifiedCount };
}

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function startWorkoutProgramExpiryScheduler() {
  const run = () => {
    void processExpiredWorkoutPrograms().catch((error) => {
      console.error('[WorkoutProgram] expiry check failed:', error);
    });
  };

  run();
  return setInterval(run, CHECK_INTERVAL_MS);
}
