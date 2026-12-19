export interface StudentWithCreatedAt {
  createdAt: string;
}

export interface MonthStudentStat {
  label: string;
  fullLabel: string;
  monthName: string;
  year: number;
  newCount: number;
  totalCount: number;
  isCurrent: boolean;
}

export function getMonthlyStudentStats(
  students: StudentWithCreatedAt[],
  months: number,
  locale: string
): MonthStudentStat[] {
  const now = new Date();
  const result: MonthStudentStat[] = [];

  for (let offset = months - 1; offset >= 0; offset--) {
    const ref = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const year = ref.getFullYear();
    const month = ref.getMonth();
    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 0, 23, 59, 59, 999);

    let newCount = 0;
    for (const student of students) {
      const created = new Date(student.createdAt);
      if (created >= monthStart && created <= monthEnd) newCount++;
    }

    let totalCount = 0;
    for (const student of students) {
      const created = new Date(student.createdAt);
      if (created <= monthEnd) totalCount++;
    }

    result.push({
      label: ref.toLocaleDateString(locale, { month: 'short' }).replace('.', ''),
      fullLabel: ref.toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
      monthName: ref.toLocaleDateString(locale, { month: 'long' }),
      year: ref.getFullYear(),
      newCount,
      totalCount,
      isCurrent: offset === 0,
    });
  }

  return result;
}

export function getNewStudentsDelta(monthStats: MonthStudentStat[]): number | null {
  if (monthStats.length < 2) return null;
  const current = monthStats[monthStats.length - 1]?.newCount ?? 0;
  const previous = monthStats[monthStats.length - 2]?.newCount ?? 0;
  return current - previous;
}
