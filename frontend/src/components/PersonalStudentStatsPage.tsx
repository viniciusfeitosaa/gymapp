import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, TrendingUp, UserPlus, Users } from 'lucide-react';
import { api } from '../services/api';
import { appLocaleToDateLocale } from '../i18n/dateLocale';
import { getMonthlyStudentStats, getNewStudentsDelta } from '../lib/studentStats';

interface StudentRow {
  id: string;
  createdAt: string;
}

const CHART_MONTHS = 6;

const LINE_VIEW = { width: 100, height: 72, padX: 8, padTop: 18, padBottom: 22 };

function buildLinePoints(
  months: ReturnType<typeof getMonthlyStudentStats>,
  maxValue: number,
  valueKey: 'newCount' | 'totalCount'
) {
  const { width, height, padX, padTop, padBottom } = LINE_VIEW;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;
  const step = months.length > 1 ? chartW / (months.length - 1) : 0;

  return months.map((month, index) => {
    const count = month[valueKey];
    const ratio = maxValue > 0 ? count / maxValue : 0;
    const x = padX + index * step;
    const y = padTop + chartH * (1 - ratio);
    return { x, y, count, month, index };
  });
}

function StatLineChart({
  months,
  maxValue,
  valueKey,
  variant = 'new',
  ariaLabel,
}: {
  months: ReturnType<typeof getMonthlyStudentStats>;
  maxValue: number;
  valueKey: 'newCount' | 'totalCount';
  variant?: 'new' | 'cumulative';
  ariaLabel: string;
}) {
  const gradientId = useId().replace(/:/g, '');
  const points = useMemo(
    () => buildLinePoints(months, maxValue, valueKey),
    [months, maxValue, valueKey]
  );

  const linePath = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1]?.x ?? LINE_VIEW.padX} ${LINE_VIEW.height - LINE_VIEW.padBottom} L ${points[0]?.x ?? LINE_VIEW.padX} ${LINE_VIEW.height - LINE_VIEW.padBottom} Z`;
  const gridY = [0.25, 0.5, 0.75].map((ratio) => {
    const y = LINE_VIEW.padTop + (LINE_VIEW.height - LINE_VIEW.padTop - LINE_VIEW.padBottom) * ratio;
    return y;
  });

  return (
    <div className="personal-stats__line-chart" role="img" aria-label={ariaLabel}>
      <svg
        viewBox={`0 0 ${LINE_VIEW.width} ${LINE_VIEW.height}`}
        className="personal-stats__line-svg"
        aria-hidden
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor={variant === 'cumulative' ? 'var(--personal-stats-chart-cumulative)' : 'var(--personal-stats-chart-new)'}
              stopOpacity="0.34"
            />
            <stop
              offset="100%"
              stopColor={variant === 'cumulative' ? 'var(--personal-stats-chart-cumulative)' : 'var(--personal-stats-chart-new)'}
              stopOpacity="0.03"
            />
          </linearGradient>
        </defs>

        {gridY.map((y) => (
          <line
            key={y}
            x1={LINE_VIEW.padX}
            y1={y}
            x2={LINE_VIEW.width - LINE_VIEW.padX}
            y2={y}
            className="personal-stats__line-grid"
          />
        ))}

        <path d={areaPath} fill={`url(#${gradientId})`} className="personal-stats__line-area" />
        <path d={linePath} className={`personal-stats__line-path personal-stats__line-path--${variant}`} />

        {points.map((point) => (
          <g key={point.month.fullLabel}>
            <circle
              cx={point.x}
              cy={point.y}
              r={1.05}
              className={`personal-stats__line-dot personal-stats__line-dot--${variant}`}
            />
            <text
              x={point.x}
              y={Math.max(10, point.y - 5)}
              textAnchor="middle"
              className="personal-stats__line-value"
            >
              {point.count}
            </text>
          </g>
        ))}
      </svg>

      <div className="personal-stats__line-labels">
        {months.map((month) => (
          <span
            key={month.fullLabel}
            className={`personal-stats__line-label ${month.isCurrent ? 'personal-stats__line-label--current' : ''}`}
          >
            {month.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function PersonalStudentStatsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const locale = appLocaleToDateLocale(i18n.language);

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadStudents = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/students');
      const data = res.data;
      const list = Array.isArray(data) ? data : (data?.students ?? []);
      setStudents(Array.isArray(list) ? list : []);
    } catch (error) {
      console.error('Erro ao carregar estatísticas de alunos:', error);
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const monthStats = useMemo(
    () => getMonthlyStudentStats(students, CHART_MONTHS, locale),
    [students, locale]
  );

  const maxNewCount = useMemo(
    () => Math.max(1, ...monthStats.map((m) => m.newCount)),
    [monthStats]
  );

  const maxTotalCount = useMemo(
    () => Math.max(1, ...monthStats.map((m) => m.totalCount)),
    [monthStats]
  );

  const newDelta = useMemo(() => getNewStudentsDelta(monthStats), [monthStats]);
  const currentMonthNew = monthStats[monthStats.length - 1]?.newCount ?? 0;
  const totalActive = students.length;

  const deltaClass =
    newDelta === null || newDelta === 0
      ? 'personal-stats__kpi-delta personal-stats__kpi-delta--neutral'
      : newDelta > 0
        ? 'personal-stats__kpi-delta'
        : 'personal-stats__kpi-delta personal-stats__kpi-delta--down';

  return (
    <div className="personal-stats w-full pb-20 md:pb-0 lg:max-w-5xl lg:mx-auto">
      <div className="personal-stats__hero mb-6 md:mb-8">
        <button
          type="button"
          onClick={() => navigate('/personal/home')}
          className="personal-stats__back"
          aria-label={t('personal.studentStats.backToHome')}
        >
          <ChevronLeft className="h-5 w-5" strokeWidth={2.25} />
        </button>
        <div className="personal-stats__hero-copy mt-4">
          <h1 className="personal-stats__title">{t('personal.studentStats.title')}</h1>
          <p className="personal-stats__subtitle">{t('personal.studentStats.subtitle')}</p>
        </div>
      </div>

      {loading ? (
        <div className="card-modern p-12 text-center">
          <div className="animate-spin w-12 h-12 border-4 border-orange-500 border-t-transparent rounded-full mx-auto" />
          <p className="text-dark-500 mt-4">{t('common.loading')}</p>
        </div>
      ) : (
        <div className="space-y-5 md:space-y-6">
          <div className="personal-stats__kpis">
            <div className="personal-stats__kpi">
              <p className="personal-stats__kpi-value">{totalActive}</p>
              <p className="personal-stats__kpi-label">{t('personal.studentStats.totalActive')}</p>
            </div>
            <div className="personal-stats__kpi">
              <p className="personal-stats__kpi-value">{currentMonthNew}</p>
              <p className="personal-stats__kpi-label">{t('personal.studentStats.newThisMonth')}</p>
              {newDelta !== null && (
                <p className={deltaClass}>
                  {t('personal.studentStats.growthVsLast', { diff: newDelta > 0 ? `+${newDelta}` : String(newDelta) })}
                </p>
              )}
            </div>
          </div>

          {totalActive === 0 ? (
            <p className="personal-stats__empty">{t('personal.studentStats.emptyState')}</p>
          ) : (
            <div className="personal-stats__charts">
              <section className="personal-stats__card card-modern p-5 md:p-6">
                <div className="flex items-start gap-3 mb-5">
                  <div className="personal-stats__chart-icon personal-stats__chart-icon--new">
                    <UserPlus className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-display font-bold text-dark-900">
                      {t('personal.studentStats.newPerMonth')}
                    </h2>
                    <p className="text-sm text-dark-500 mt-0.5">{t('personal.studentStats.newPerMonthHint')}</p>
                  </div>
                </div>
                <StatLineChart
                  months={monthStats}
                  maxValue={maxNewCount}
                  valueKey="newCount"
                  variant="new"
                  ariaLabel={t('personal.studentStats.newPerMonth')}
                />
              </section>

              <section className="personal-stats__card card-modern p-5 md:p-6">
                <div className="flex items-start gap-3 mb-5">
                  <div className="personal-stats__chart-icon personal-stats__chart-icon--cumulative">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-display font-bold text-dark-900">
                      {t('personal.studentStats.cumulativeTotal')}
                    </h2>
                    <p className="text-sm text-dark-500 mt-0.5">{t('personal.studentStats.cumulativeHint')}</p>
                  </div>
                </div>
                <StatLineChart
                  months={monthStats}
                  maxValue={maxTotalCount}
                  valueKey="totalCount"
                  variant="cumulative"
                  ariaLabel={t('personal.studentStats.cumulativeTotal')}
                />
              </section>

              <section className="personal-stats__table-section personal-stats__card card-modern p-5 md:p-6">
                <div className="flex items-start gap-3 mb-4 md:mb-5">
                  <div className="personal-stats__chart-icon personal-stats__chart-icon--table shrink-0">
                    <Users className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-display font-bold text-dark-900">
                      {t('personal.studentStats.monthBreakdown')}
                    </h2>
                    <p className="text-sm text-dark-500 mt-0.5">{t('personal.studentStats.monthBreakdownHint')}</p>
                  </div>
                </div>

                <div className="personal-stats__table" role="table" aria-label={t('personal.studentStats.monthBreakdown')}>
                  <div className="personal-stats__table-head" role="row">
                    <span role="columnheader">{t('personal.studentStats.columnMonth')}</span>
                    <span role="columnheader">{t('personal.studentStats.columnNew')}</span>
                    <span role="columnheader">{t('personal.studentStats.columnTotal')}</span>
                  </div>
                  <ul className="personal-stats__table-body">
                    {[...monthStats].reverse().map((month) => (
                      <li
                        key={month.fullLabel}
                        role="row"
                        className={`personal-stats__table-row ${month.isCurrent ? 'personal-stats__table-row--current' : ''}`}
                      >
                        <div className="personal-stats__month-cell" role="cell">
                          <div className="personal-stats__month-text">
                            <span className="personal-stats__month-name">{month.monthName}</span>
                            <span className="personal-stats__month-year">{month.year}</span>
                          </div>
                        </div>
                        <div className="personal-stats__metric-cell" role="cell">
                          <span
                            className={`personal-stats__new-pill ${
                              month.newCount > 0
                                ? 'personal-stats__new-pill--active'
                                : 'personal-stats__new-pill--zero'
                            }`}
                          >
                            {month.newCount > 0
                              ? t('personal.studentStats.newCountShort', { count: month.newCount })
                              : t('personal.studentStats.noNewShort')}
                          </span>
                        </div>
                        <div className="personal-stats__metric-cell personal-stats__metric-cell--total" role="cell">
                          <span className="personal-stats__total-value tabular-nums">{month.totalCount}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
