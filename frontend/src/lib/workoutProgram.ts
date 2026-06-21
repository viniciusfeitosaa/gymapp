import { isAfter, isBefore, parseISO, startOfDay } from 'date-fns';

export type WorkoutProgramStatus = 'unset' | 'upcoming' | 'active' | 'expired';

function parseDateOnly(value: string): Date {
  const normalized = value.length >= 10 ? value.slice(0, 10) : value;
  return startOfDay(parseISO(normalized));
}

export function toDateInputValue(value?: string | null): string {
  if (!value) return '';
  return value.slice(0, 10);
}

export function getWorkoutProgramStatus(
  startDate?: string | null,
  endDate?: string | null,
  referenceDate: Date = new Date()
): WorkoutProgramStatus {
  if (!startDate && !endDate) return 'unset';

  const today = startOfDay(referenceDate);

  if (startDate) {
    const start = parseDateOnly(startDate);
    if (isBefore(today, start)) return 'upcoming';
  }

  if (endDate) {
    const end = parseDateOnly(endDate);
    if (isAfter(today, end)) return 'expired';
  }

  return 'active';
}

export function formatProgramDate(value: string | null | undefined, locale: string): string {
  if (!value) return '';
  const date = parseDateOnly(value);
  return date.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });
}
