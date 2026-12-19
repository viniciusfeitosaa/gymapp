export type ExerciseCategory = 'STRENGTH' | 'STRETCHING' | 'AEROBIC';

export const DEFAULT_WORKOUT_SECTION_ORDER: ExerciseCategory[] = ['STRETCHING', 'AEROBIC', 'STRENGTH'];

const VALID_CATEGORIES: ExerciseCategory[] = ['STRENGTH', 'STRETCHING', 'AEROBIC'];

export function exerciseCategoryOf(exercise: { category?: string | null }): ExerciseCategory {
  if (exercise.category === 'STRETCHING' || exercise.category === 'AEROBIC') return exercise.category;
  return 'STRENGTH';
}

export function normalizeSectionOrder(order: unknown): ExerciseCategory[] {
  const parsed = Array.isArray(order)
    ? order.filter(
        (value): value is ExerciseCategory =>
          typeof value === 'string' && VALID_CATEGORIES.includes(value as ExerciseCategory)
      )
    : [];
  const unique = parsed.filter((category, index) => parsed.indexOf(category) === index);
  return [...unique, ...DEFAULT_WORKOUT_SECTION_ORDER.filter((category) => !unique.includes(category))];
}

export function reorderSectionOrder(
  order: ExerciseCategory[],
  fromPos: number,
  toPos: number
): ExerciseCategory[] {
  if (fromPos === toPos || fromPos < 0 || toPos < 0 || fromPos >= order.length || toPos >= order.length) {
    return order;
  }
  const next = [...order];
  const [moved] = next.splice(fromPos, 1);
  next.splice(toPos, 0, moved);
  return next;
}

export type ExerciseLike = { category?: string | null; order: number };

export function sortExercisesBySectionOrder<T extends ExerciseLike>(
  exercises: T[],
  sectionOrder: unknown
): T[] {
  const orderedSections = normalizeSectionOrder(sectionOrder);
  const grouped = new Map<ExerciseCategory, T[]>();
  for (const category of VALID_CATEGORIES) grouped.set(category, []);

  for (const exercise of [...exercises].sort((a, b) => a.order - b.order)) {
    grouped.get(exerciseCategoryOf(exercise))!.push(exercise);
  }

  return orderedSections.flatMap((category) => grouped.get(category)!);
}

export function getSectionTitleKey(category: ExerciseCategory, audience: 'personal' | 'student' = 'personal') {
  if (category === 'STRETCHING') {
    return audience === 'student' ? 'student.stretchingTitle' : 'personal.workouts.stretchingTitle';
  }
  if (category === 'AEROBIC') {
    return audience === 'student' ? 'student.aerobicTitle' : 'personal.workouts.aerobicTitle';
  }
  return audience === 'student' ? 'student.exercisesTitle' : 'personal.workouts.exercisesTitle';
}
