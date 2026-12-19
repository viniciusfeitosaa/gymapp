export interface WorkoutLogDate {
  date: string;
}

export function toDateKey(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getUniqueWorkoutDays(logs: WorkoutLogDate[]): Set<string> {
  return new Set(logs.map((log) => toDateKey(log.date)));
}

export interface MonthDayCell {
  day: number | null;
  dateKey: string | null;
  isWorkout: boolean;
  isToday: boolean;
}

export function buildMonthGrid(
  year: number,
  month: number,
  workoutDays: Set<string>,
  todayKey: string
): MonthDayCell[] {
  const lastDay = new Date(year, month + 1, 0).getDate();
  const startOffset = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells: MonthDayCell[] = [];

  for (let i = 0; i < startOffset; i++) {
    cells.push({ day: null, dateKey: null, isWorkout: false, isToday: false });
  }

  for (let day = 1; day <= lastDay; day++) {
    const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells.push({
      day,
      dateKey,
      isWorkout: workoutDays.has(dateKey),
      isToday: dateKey === todayKey,
    });
  }

  return cells;
}

export interface MonthComparison {
  label: string;
  fullLabel: string;
  count: number;
  isCurrent: boolean;
}

export function getMonthlyComparison(
  logs: WorkoutLogDate[],
  months: number,
  locale: string
): MonthComparison[] {
  const workoutDays = getUniqueWorkoutDays(logs);
  const now = new Date();
  const result: MonthComparison[] = [];

  for (let offset = months - 1; offset >= 0; offset--) {
    const ref = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const year = ref.getFullYear();
    const month = ref.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    let count = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (workoutDays.has(key)) count++;
    }

    result.push({
      label: ref.toLocaleDateString(locale, { month: 'short' }).replace('.', ''),
      fullLabel: ref.toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
      count,
      isCurrent: offset === 0,
    });
  }

  return result;
}

export function countWorkoutDaysInMonth(
  workoutDays: Set<string>,
  year: number,
  month: number
): number {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let count = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (workoutDays.has(key)) count++;
  }
  return count;
}

export type EvolutionMotivationLevel =
  | 'empty'
  | 'firstSteps'
  | 'comeback'
  | 'improving'
  | 'steady'
  | 'strong'
  | 'elite';

export interface EvolutionMotivation {
  level: EvolutionMotivationLevel;
  levelNumber: number;
  totalSixMonths: number;
  currentMonth: number;
  previousMonth: number;
  trend: 'up' | 'down' | 'flat' | 'none';
}

export function getEvolutionMotivation(
  monthComparison: MonthComparison[],
  streak: number
): EvolutionMotivation {
  const totalSixMonths = monthComparison.reduce((sum, month) => sum + month.count, 0);
  const currentMonth = monthComparison[monthComparison.length - 1]?.count ?? 0;
  const previousMonth = monthComparison[monthComparison.length - 2]?.count ?? 0;

  let trend: EvolutionMotivation['trend'] = 'none';
  if (monthComparison.length >= 2) {
    if (currentMonth > previousMonth) trend = 'up';
    else if (currentMonth < previousMonth) trend = 'down';
    else trend = 'flat';
  }

  const base = { totalSixMonths, currentMonth, previousMonth, trend };

  if (totalSixMonths === 0) {
    return { ...base, level: 'empty', levelNumber: 1 };
  }

  if (streak >= 14 || totalSixMonths >= 40 || currentMonth >= 16) {
    return { ...base, level: 'elite', levelNumber: 5 };
  }

  if (streak >= 7 || totalSixMonths >= 24 || currentMonth >= 10) {
    return { ...base, level: 'strong', levelNumber: 4 };
  }

  if (trend === 'down' && previousMonth >= 2 && currentMonth < previousMonth) {
    return { ...base, level: 'comeback', levelNumber: 2 };
  }

  if (trend === 'up' && currentMonth >= 2) {
    return { ...base, level: 'improving', levelNumber: 3 };
  }

  if (totalSixMonths >= 10 || (trend === 'flat' && currentMonth >= 4)) {
    return { ...base, level: 'steady', levelNumber: 3 };
  }

  if (totalSixMonths <= 4) {
    return { ...base, level: 'firstSteps', levelNumber: 1 };
  }

  return { ...base, level: 'steady', levelNumber: 3 };
}
