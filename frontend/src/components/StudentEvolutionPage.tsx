import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Flame, TrendingUp } from 'lucide-react';
import { api } from '../services/api';
import { appLocaleToDateLocale } from '../i18n/dateLocale';
import {
  buildMonthGrid,
  countWorkoutDaysInMonth,
  getEvolutionMotivation,
  getMonthlyComparison,
  getUniqueWorkoutDays,
  toDateKey,
} from '../lib/workoutEvolution';

interface WorkoutLogItem {
  id: string;
  date: string;
}

const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const CHART_MONTHS = 6;

export function StudentEvolutionPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const locale = appLocaleToDateLocale(i18n.language);
  const today = useMemo(() => new Date(), []);
  const todayKey = toDateKey(today);

  const [logs, setLogs] = useState<WorkoutLogItem[]>([]);
  const [streak, setStreak] = useState(0);
  const [loading, setLoading] = useState(true);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [logsRes, streakRes] = await Promise.all([
        api.get('/workouts/my-logs'),
        api.get('/workouts/streak-stats'),
      ]);
      setLogs(Array.isArray(logsRes.data) ? logsRes.data : []);
      setStreak(typeof streakRes.data?.streak === 'number' ? streakRes.data.streak : 0);
    } catch (error) {
      console.error('Erro ao carregar evolução:', error);
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const workoutDays = useMemo(() => getUniqueWorkoutDays(logs), [logs]);
  const monthGrid = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, workoutDays, todayKey),
    [viewYear, viewMonth, workoutDays, todayKey]
  );
  const monthComparison = useMemo(
    () => getMonthlyComparison(logs, CHART_MONTHS, locale),
    [logs, locale]
  );
  const monthWorkoutCount = useMemo(
    () => countWorkoutDaysInMonth(workoutDays, viewYear, viewMonth),
    [workoutDays, viewYear, viewMonth]
  );
  const maxMonthCount = useMemo(
    () => Math.max(1, ...monthComparison.map((m) => m.count)),
    [monthComparison]
  );
  const motivation = useMemo(
    () => getEvolutionMotivation(monthComparison, streak),
    [monthComparison, streak]
  );

  const monthLabel = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1).toLocaleDateString(locale, {
        month: 'long',
        year: 'numeric',
      }),
    [viewYear, viewMonth, locale]
  );

  const canGoNext =
    viewYear < today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth < today.getMonth());

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
      return;
    }
    setViewMonth((m) => m - 1);
  };

  const goNextMonth = () => {
    if (!canGoNext) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
      return;
    }
    setViewMonth((m) => m + 1);
  };

  return (
    <div className="student-evolution pb-20 md:pb-0">
      <div className="student-evolution__hero mb-6">
        <button
          type="button"
          onClick={() => navigate('/student/dashboard')}
          className="student-evolution__back"
          aria-label={t('student.backToHome')}
        >
          <ChevronLeft className="h-5 w-5" strokeWidth={2.25} />
        </button>
        <div className="mt-4">
          <p className="student-evolution__eyebrow">{t('student.evolutionEyebrow')}</p>
          <h1 className="student-evolution__title">{t('student.evolutionTitle')}</h1>
          <p className="student-evolution__subtitle">{t('student.evolutionSubtitle')}</p>
        </div>
        <div className="student-evolution__streak-pill">
          <Flame className="h-4 w-4 text-orange-500" aria-hidden />
          <span className="font-bold text-dark-900 tabular-nums">{streak}</span>
          <span className="text-dark-500 text-sm">{t('student.streakDays')}</span>
        </div>
      </div>

      {loading ? (
        <div className="card-modern p-12 text-center">
          <div className="animate-spin w-12 h-12 border-4 border-accent-500 border-t-transparent rounded-full mx-auto" />
          <p className="text-dark-500 mt-4">{t('common.loading')}</p>
        </div>
      ) : (
        <div className="space-y-5">
          <section className="student-evolution__card card-modern p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-display font-bold text-dark-900 capitalize">
                  {monthLabel}
                </h2>
                <p className="text-sm text-dark-500 mt-0.5">
                  {t('student.evolutionWorkoutDays', { count: monthWorkoutCount })}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  className="student-evolution__nav-btn"
                  aria-label={t('student.previousMonth')}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={goNextMonth}
                  disabled={!canGoNext}
                  className="student-evolution__nav-btn disabled:opacity-35 disabled:pointer-events-none"
                  aria-label={t('student.nextMonth')}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="student-evolution__weekdays" aria-hidden>
              {WEEKDAY_KEYS.map((key) => (
                <span key={key} className="student-evolution__weekday">
                  {t(`student.evolutionWeekday.${key}`)}
                </span>
              ))}
            </div>

            <div className="student-evolution__calendar" role="grid" aria-label={monthLabel}>
              {monthGrid.map((cell, index) => {
                if (cell.day === null) {
                  return <div key={`empty-${index}`} className="student-evolution__day student-evolution__day--empty" />;
                }

                const classes = [
                  'student-evolution__day',
                  cell.isWorkout ? 'student-evolution__day--workout' : '',
                  cell.isToday ? 'student-evolution__day--today' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <div
                    key={cell.dateKey}
                    role="gridcell"
                    className={classes}
                    aria-label={
                      cell.isWorkout
                        ? t('student.evolutionDayWithWorkout', { day: cell.day })
                        : String(cell.day)
                    }
                  >
                    <span>{cell.day}</span>
                  </div>
                );
              })}
            </div>

            {monthWorkoutCount === 0 && (
              <p className="text-center text-sm text-dark-400 mt-4">{t('student.evolutionNoWorkouts')}</p>
            )}
          </section>

          <section className="student-evolution__card card-modern p-5">
            <div className="flex items-start gap-3 mb-5">
              <div className="student-evolution__chart-icon">
                <TrendingUp className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-display font-bold text-dark-900">
                  {t('student.evolutionComparison')}
                </h2>
                <p className="text-sm text-dark-500 mt-0.5">{t('student.evolutionComparisonHint')}</p>
              </div>
            </div>

            <div
              className="student-evolution__chart"
              role="img"
              aria-label={t('student.evolutionComparison')}
            >
              {monthComparison.map((month) => {
                const heightPct = month.count === 0 ? 4 : Math.max(12, (month.count / maxMonthCount) * 100);
                return (
                  <div key={month.fullLabel} className="student-evolution__bar-col">
                    <span className="student-evolution__bar-value tabular-nums">{month.count}</span>
                    <div className="student-evolution__bar-track">
                      <div
                        className={`student-evolution__bar-fill ${month.isCurrent ? 'student-evolution__bar-fill--current' : ''}`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`student-evolution__bar-label ${month.isCurrent ? 'student-evolution__bar-label--current' : ''}`}
                    >
                      {month.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div
              className={`student-evolution__motivation student-evolution__motivation--${motivation.level}`}
              role="status"
            >
              <div className="student-evolution__motivation-head">
                <span className="student-evolution__motivation-level">
                  {t('student.evolutionMotivationLevel', { level: motivation.levelNumber })}
                </span>
                <span className="student-evolution__motivation-badge">
                  {t(`student.evolutionMotivation.${motivation.level}.badge`)}
                </span>
              </div>
              <p className="student-evolution__motivation-title">
                {t(`student.evolutionMotivation.${motivation.level}.title`)}
              </p>
              <p className="student-evolution__motivation-message">
                {t(`student.evolutionMotivation.${motivation.level}.message`, {
                  count: motivation.currentMonth,
                  total: motivation.totalSixMonths,
                  streak,
                })}
              </p>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
