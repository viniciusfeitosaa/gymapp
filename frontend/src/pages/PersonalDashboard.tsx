import { useState, useEffect, useMemo, useRef, type ComponentType, type ReactNode, type DragEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import { LogOut, Users, Dumbbell, Plus, X, Copy, Check, Trash2, AlertTriangle, Home, User as UserIcon, Edit2, Pen, MessageCircle, Crown, Lock, Unlock, Calendar, CalendarDays, Loader2, Palette, Search, ChevronDown, ChevronUp, GripVertical, Mail, Phone, MapPin, CreditCard, Zap, TrendingUp, ArrowUpRight, FileText, HeartPulse, type LucideProps } from 'lucide-react';
import { formatPaymentDueDay } from '../lib/paymentDueDay';
import { CustomSelect } from '../components/CustomSelect';
import { GymCodeIcon } from '../components/GymCodeIcon';
import { ModalPortal } from '../components/ModalPortal';
import { DeleteAccountModal } from '../components/DeleteAccountModal';
import { AccountDeletionSection } from '../components/AccountDeletionSection';
import { SubscriptionPanel } from '../components/SubscriptionPanel';
import { PersonalBrandSettings } from '../components/PersonalBrandSettings';
import { PersonalLogoUpload } from '../components/PersonalLogoUpload';
import { ExerciseImageUpload } from '../components/ExerciseImageUpload';
import { resolveAssetUrl } from '../lib/resolveAssetUrl';
import { appLocaleToDateLocale } from '../i18n/dateLocale';
import { useWeekdayOptions, useWeekdayShortMap, getTodayWeekday } from '../i18n/useWeekdayOptions';
import { PersonalNotificationCenter } from '../components/PersonalNotificationCenter';
import { PersonalStudentStatsPage } from '../components/PersonalStudentStatsPage';
import { BrDateInput } from '../components/BrDateInput';
import { applyNativeSafeAreas } from '../lib/applyNativeSafeAreas';
import {
  formatProgramDate,
  getWorkoutProgramStatus,
  toDateInputValue,
} from '../lib/workoutProgram';
import { isoToBrDate } from '../lib/brDateInput';
import {
  DEFAULT_WORKOUT_SECTION_ORDER,
  exerciseCategoryOf,
  getSectionTitleKey,
  normalizeSectionOrder,
  reorderSectionOrder,
  sortExercisesBySectionOrder,
  type ExerciseCategory,
} from '../lib/workoutSections';

interface Student {
  id: string;
  name: string;
  accessCode: string;
  createdAt?: string;
  phone?: string;
  email?: string;
  weight?: number;
  height?: number;
  bodyFatPercent?: number | null;
  muscleMassPercent?: number | null;
  chestCm?: number | null;
  waistCm?: number | null;
  hipCm?: number | null;
  rightArmCm?: number | null;
  leftArmCm?: number | null;
  rightThighCm?: number | null;
  leftThighCm?: number | null;
  rightCalfCm?: number | null;
  leftCalfCm?: number | null;
  trainingDays: string[];
  paymentDueDay?: number | null;
  isTrainingBlocked?: boolean;
  workoutProgramStartDate?: string | null;
  workoutProgramEndDate?: string | null;
  workoutProgramAdjustmentPending?: boolean;
  medicalReportUrl?: string | null;
  medicalConditionNote?: string | null;
  medicalReportUpdatedAt?: string | null;
}

interface Exercise {
  id?: string;
  name: string;
  sets: number;
  reps: string;
  rest?: string;
  weight?: string;
  notes?: string;
  videoUrl?: string;
  imageUrl?: string;
  order: number;
  category?: ExerciseCategory;
}

function createDefaultExercise(category: ExerciseCategory, order: number): Exercise {
  if (category === 'STRETCHING') {
    return {
      name: '',
      sets: 1,
      reps: '30s',
      rest: '',
      weight: '',
      notes: '',
      videoUrl: '',
      imageUrl: '',
      order,
      category: 'STRETCHING',
    };
  }
  if (category === 'AEROBIC') {
    return {
      name: '',
      sets: 1,
      reps: '20 min',
      rest: '',
      weight: '',
      notes: '',
      videoUrl: '',
      imageUrl: '',
      order,
      category: 'AEROBIC',
    };
  }
  return {
    name: '',
    sets: 3,
    reps: '12',
    rest: '60s',
    weight: '',
    notes: '',
    videoUrl: '',
    imageUrl: '',
    order,
    category: 'STRENGTH',
  };
}

function exercisesForCategory(exercises: Exercise[], category: ExerciseCategory) {
  return exercises
    .map((exercise, index) => ({ exercise, index }))
    .filter(({ exercise }) => exerciseCategoryOf(exercise) === category);
}

function countExercisesForCategory(exercises: Exercise[], category: ExerciseCategory) {
  return exercises.filter((exercise) => exerciseCategoryOf(exercise) === category).length;
}

function reorderExercisesInCategory(
  exercises: Exercise[],
  category: ExerciseCategory,
  fromPos: number,
  toPos: number
): Exercise[] {
  if (fromPos === toPos) return exercises;

  const categorySlots = exercises
    .map((exercise, index) => ({ exercise, index }))
    .filter(({ exercise }) => exerciseCategoryOf(exercise) === category);

  if (fromPos < 0 || toPos < 0 || fromPos >= categorySlots.length || toPos >= categorySlots.length) {
    return exercises;
  }

  const reordered = [...categorySlots];
  const [moved] = reordered.splice(fromPos, 1);
  reordered.splice(toPos, 0, moved);

  const result = [...exercises];
  categorySlots.forEach(({ index }, slotIndex) => {
    result[index] = reordered[slotIndex].exercise;
  });

  return result;
}

function buildExercisesForSave(exercises: Exercise[], sectionOrder: ExerciseCategory[]) {
  let order = 0;
  const result: Exercise[] = [];
  for (const category of normalizeSectionOrder(sectionOrder)) {
    for (const { exercise } of exercisesForCategory(exercises, category)) {
      result.push({ ...exercise, category, order: order++ });
    }
  }
  return result;
}

interface Workout {
  id: string;
  name: string;
  dayOfWeek: string;
  description?: string;
  isActive: boolean;
  studentId: string;
  student?: {
    name: string;
  };
  exercises: Exercise[];
  sectionOrder?: ExerciseCategory[];
  createdAt: string;
}

type CatalogExercise = Exercise & {
  key: string;
  usageCount: number;
  workoutNames: string[];
};

function buildExerciseCatalog(workouts: Workout[]): CatalogExercise[] {
  const byKey = new Map<string, CatalogExercise>();

  for (const workout of workouts) {
    for (const exercise of workout.exercises ?? []) {
      const name = exercise.name?.trim();
      if (!name) continue;

      const key = name.toLowerCase();
      const existing = byKey.get(key);

      if (!existing) {
        byKey.set(key, {
          ...exercise,
          name,
          key,
          usageCount: 1,
          workoutNames: [workout.name],
          order: exercise.order ?? 0,
        });
        continue;
      }

      existing.usageCount += 1;
      if (!existing.workoutNames.includes(workout.name)) {
        existing.workoutNames.push(workout.name);
      }
    }
  }

  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

function filterExerciseCatalog(
  catalog: CatalogExercise[],
  search: string,
  studentFilter: string,
  workouts: Workout[]
): CatalogExercise[] {
  const sourceWorkouts = studentFilter
    ? workouts.filter((workout) => workout.studentId === studentFilter)
    : workouts;
  const base = studentFilter ? buildExerciseCatalog(sourceWorkouts) : catalog;
  const query = search.trim().toLowerCase();
  if (!query) return base;
  return base.filter((exercise) => exercise.name.toLowerCase().includes(query));
}

type SuggestedExerciseImage = {
  id: string;
  title: string;
  imageUrl: string;
  thumbUrl: string;
  source: string;
  author?: string;
};

type SuggestedExerciseVideo = {
  id: string;
  title: string;
  channelTitle: string;
  videoUrl: string;
  embedUrl: string;
  thumbUrl: string;
};

const normalizeText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const IMAGE_SUGGESTIONS_CACHE = new Map<string, SuggestedExerciseImage[]>();

const buildImageSearchTerm = (exerciseName: string) => {
  // Para imagem, priorizamos o nome cru do exercício para evitar resultados genéricos.
  return exerciseName.replace(/[–—]/g, '-').trim();
};

const YOUTUBE_SUGGESTIONS_CACHE = new Map<string, SuggestedExerciseVideo[]>();

const buildYoutubeSearchTerm = (exerciseName: string) => {
  const normalized = exerciseName.replace(/[–—]/g, '-').trim();
  return `${normalized} como fazer execução correta`;
};

const getYoutubeVideoId = (url?: string) => {
  if (!url) return null;
  const match = url.match(/(?:v=|youtu\.be\/|embed\/)([a-zA-Z0-9_-]{11})/);
  return match?.[1] || null;
};

function ExerciseVideoSuggestions({
  exerciseName,
  selectedVideoUrl,
  onSelect,
}: {
  exerciseName: string;
  selectedVideoUrl?: string;
  onSelect: (url: string) => void;
}) {
  const { t } = useTranslation();
  const [videos, setVideos] = useState<SuggestedExerciseVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const trimmed = exerciseName.trim();
    if (!trimmed) {
      setVideos([]);
      setError('');
      return;
    }

    const query = buildYoutubeSearchTerm(trimmed);
    const cacheKey = normalizeText(query);
    const cached = YOUTUBE_SUGGESTIONS_CACHE.get(cacheKey);
    if (cached) {
      setVideos(cached);
      setError('');
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        setLoading(true);
        setError('');
        const { data } = await api.get('/workouts/youtube/suggestions', {
          params: { q: query, maxResults: 8 },
        });
        const list = Array.isArray(data?.videos) ? data.videos : [];
        const mapped: SuggestedExerciseVideo[] = list.map((item: any) => ({
          id: String(item.id),
          title: String(item.title || t('common.video')),
          channelTitle: String(item.channelTitle || t('common.channel')),
          videoUrl: String(item.watchUrl || ''),
          embedUrl: String(item.embedUrl || ''),
          thumbUrl: String(item.thumbnailUrl || ''),
        }));
        YOUTUBE_SUGGESTIONS_CACHE.set(cacheKey, mapped);
        setVideos(mapped);
      } catch (err) {
        setVideos([]);
        setError(t('errors.youtubeLoad'));
      } finally {
        setLoading(false);
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [exerciseName]);

  if (!exerciseName.trim()) return null;

  return (
    <div className="mt-2">
      <p className="text-xs text-dark-500 mb-2">{t('personal.suggestions.youtubeTitle')}</p>
      {loading && <p className="text-xs text-dark-400 mb-2">{t('personal.suggestions.youtubeLoading')}</p>}
      {error && <p className="text-xs text-red-500 mb-2">{error}</p>}
      {!loading && videos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 snap-x snap-mandatory">
          {videos.map((item) => {
            const isSelected = selectedVideoUrl === item.videoUrl;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.videoUrl)}
                className={`min-w-[180px] rounded-xl border-2 bg-white overflow-hidden text-left snap-start transition-all ${
                  isSelected
                    ? 'border-accent-500 shadow-medium'
                    : 'border-dark-200 hover:border-accent-300'
                }`}
              >
                <img
                  src={item.thumbUrl}
                  alt={item.title}
                  className="w-full h-24 object-cover"
                  loading="lazy"
                />
                <div className="px-2 py-1.5">
                  <p className="text-[11px] font-semibold text-dark-700 leading-tight">{item.title}</p>
                  <p className="text-[10px] text-dark-500 mt-0.5 truncate">{item.channelTitle}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
      {!loading && !error && videos.length === 0 && (
        <p className="text-[11px] text-dark-400">{t('personal.suggestions.youtubeEmpty')}</p>
      )}
      <p className="text-[11px] text-dark-400 mt-2">
        {t('personal.suggestions.youtubeHint')}
      </p>
    </div>
  );
}

function ExerciseImageSuggestions({
  exerciseName,
  selectedImageUrl,
  onSelect,
}: {
  exerciseName: string;
  selectedImageUrl?: string;
  onSelect: (url: string) => void;
}) {
  const { t } = useTranslation();
  const [images, setImages] = useState<SuggestedExerciseImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const trimmed = exerciseName.trim();
    if (!trimmed || trimmed.length < 3) {
      setImages([]);
      setError('');
      return;
    }

    const query = buildImageSearchTerm(trimmed);
    const cacheKey = normalizeText(query);
    const cached = IMAGE_SUGGESTIONS_CACHE.get(cacheKey);
    if (cached) {
      setImages(cached);
      setError('');
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        setLoading(true);
        setError('');
        const { data } = await api.get('/workouts/image/suggestions', {
          params: { q: query, maxResults: 8 },
        });
        const list = Array.isArray(data?.images) ? data.images : [];
        const mapped: SuggestedExerciseImage[] = list.map((item: any) => ({
          id: String(item.id),
          title: String(item.title || t('common.image')),
          imageUrl: String(item.imageUrl || ''),
          thumbUrl: String(item.thumbUrl || ''),
          source: String(item.source || 'source'),
          author: String(item.author || ''),
        })).filter((i: SuggestedExerciseImage) => i.imageUrl && i.thumbUrl);
        IMAGE_SUGGESTIONS_CACHE.set(cacheKey, mapped);
        setImages(mapped);
      } catch (err) {
        setImages([]);
        setError(t('errors.imagesLoad'));
      } finally {
        setLoading(false);
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [exerciseName]);

  if (!exerciseName.trim()) return null;
  if (!loading && !error && images.length === 0) return null;

  return (
    <div className="mt-2">
      {loading && <p className="text-xs text-dark-400 mb-2">{t('common.loading')}</p>}
      {error && <p className="text-xs text-red-500 mb-2">{error}</p>}
      {!loading && images.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 snap-x snap-mandatory">
          {images.map((item) => {
            const isSelected = selectedImageUrl === item.imageUrl;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.imageUrl)}
                className={`min-w-[180px] rounded-xl border-2 bg-white overflow-hidden text-left snap-start transition-all ${
                  isSelected
                    ? 'border-accent-500 shadow-medium'
                    : 'border-dark-200 hover:border-accent-300'
                }`}
              >
                <img
                  src={item.thumbUrl}
                  alt={item.title}
                  className="w-full h-24 object-cover"
                  loading="lazy"
                />
                <div className="px-2 py-1.5">
                  <p className="text-[11px] font-semibold text-dark-700 leading-tight">{item.title}</p>
                  <p className="text-[10px] text-dark-500 mt-0.5 truncate">
                    {item.author ? `${item.author} · ${item.source}` : item.source}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function PersonalDashboard() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const currentPath = location.pathname.split('/').pop() || 'home';
  const isHome = currentPath === 'home';

  useEffect(() => {
    applyNativeSafeAreas();
  }, []);

  const menuItems = useMemo(
    () => [
      { id: 'home', label: t('nav.personal.home'), icon: Home, path: '/personal/home' },
      { id: 'alunos', label: t('nav.personal.students'), icon: Users, path: '/personal/alunos' },
      { id: 'treinos', label: t('nav.personal.workouts'), icon: Dumbbell, path: '/personal/treinos' },
      { id: 'perfil', label: t('nav.personal.profile'), icon: UserIcon, path: '/personal/perfil' },
    ],
    [t]
  );

  const desktopMenu = (
    <nav className="flex items-center gap-2">
      {menuItems.map((item) => {
        const Icon = item.icon;
        const isActive = currentPath === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => navigate(item.path)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
              isActive
                ? 'bg-gradient-accent text-white shadow-medium'
                : 'text-dark-600 hover:bg-dark-100'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span className="text-sm">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  const desktopUserActions = (
    <div className="flex items-center gap-2 md:gap-4">
      <PersonalNotificationCenter />
      <div className="text-right hidden lg:block">
        <p className="text-xs md:text-sm font-semibold text-dark-900">{user?.name}</p>
        <p className="text-[10px] md:text-xs text-slate-500">{user?.email}</p>
      </div>
      <button
        type="button"
        onClick={logout}
        className="p-1.5 md:p-2.5 text-dark-600 hover:text-red-600 hover:bg-red-50 rounded-lg md:rounded-xl transition-all duration-200"
        title={t('personal.logout')}
      >
        <LogOut className="w-4 h-4 md:w-5 md:h-5" />
      </button>
    </div>
  );

  return (
    <div className="native-app-layout personal-app-layout student-app-ambient min-h-screen w-full max-w-[100vw] overflow-x-hidden">
      <div className="student-app-ambient__backdrop" aria-hidden>
        <div className="student-app-ambient__orb student-app-ambient__orb--warm" />
        <div className="student-app-ambient__orb student-app-ambient__orb--cool" />
        <div className="student-app-ambient__orb student-app-ambient__orb--glow" />
      </div>
      <header
        className={`native-app-header bg-white/80 backdrop-blur-xl shadow-soft border-b border-dark-100 z-50 ${
          isHome ? '' : 'hidden md:block sticky top-0'
        }`}
      >
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8">
          <div className="relative flex h-16 items-center justify-between gap-3 md:h-24">
            <div
              className={`min-w-0 shrink-0 items-center gap-2.5 pb-[5px] md:gap-4 ${
                isHome ? 'flex' : 'hidden md:flex md:invisible md:pointer-events-none'
              }`}
              aria-hidden={!isHome}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-accent shadow-medium md:h-14 md:w-14 md:rounded-2xl">
                <GymCodeIcon size={36} className="text-white" />
              </div>
              <div className="flex min-w-0 flex-col justify-center">
                <h1 className="m-0 truncate font-display text-lg font-bold leading-none bg-gradient-accent bg-clip-text text-transparent md:text-3xl">
                  Gym Code
                </h1>
                <p className="m-0 mt-1 truncate text-[10px] font-medium leading-none text-slate-500 md:text-sm">
                  {t('personal.panelTitle')}
                </p>
              </div>
            </div>

            <div className="hidden md:block absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              {desktopMenu}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1">
              {isHome && (
                <PersonalNotificationCenter iconClassName="w-5 h-5" compact className="md:hidden" />
              )}
              <div className="hidden md:block">{desktopUserActions}</div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`native-app-main !mt-0 w-full max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8 ${
          isHome ? 'py-4 md:py-8' : 'personal-subpage-main pt-1 pb-4 md:pt-3 md:pb-8'
        }`}
      >
        {currentPath === 'home' && <DashboardHome />}
        {currentPath === 'estatisticas-alunos' && <PersonalStudentStatsPage />}
        {currentPath === 'alunos' && <AlunosPage />}
        {currentPath === 'treinos' && <TreinosPage />}
        {currentPath === 'perfil' && <PerfilPage />}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="native-bottom-nav md:hidden bg-white border-t border-dark-200 shadow-strong z-50 box-border">
        <div className="native-bottom-nav-inner grid grid-cols-4 min-h-[3.5rem]">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentPath === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.path)}
                className={`flex flex-col items-center justify-center gap-1 transition-all ${
                  isActive ? 'text-accent-600' : 'text-dark-400'
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? 'scale-110' : ''}`} />
                <span className="text-xs font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

interface RecentLogItem {
  id: string;
  date: string;
  completed: boolean;
  workout: { id: string; name: string; dayOfWeek: string };
  student: { id: string; name: string };
}

const TZ_BR = 'America/Sao_Paulo';
function toDateKeyBR(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ_BR, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

const DAYS_OF_WEEK = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

function PersonalSubpageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-4 md:mb-6">
      <div className="flex items-start justify-between gap-2 py-5 md:block md:py-0">
        <div className="min-w-0 flex-1 md:pt-2.5">
          <h2 className="text-2xl md:text-4xl font-display font-bold text-dark-900 mb-1 md:mb-2">
            {title}
          </h2>
          <p className="text-dark-500 text-sm md:text-lg">{subtitle}</p>
        </div>
        <PersonalNotificationCenter iconClassName="w-5 h-5" compact className="shrink-0 md:hidden" />
      </div>
    </div>
  );
}

function DashboardHome() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const isPro = (user?.maxStudentsAllowed ?? 2) > 2;
  const [students, setStudents] = useState<Student[]>([]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [recentLogs, setRecentLogs] = useState<RecentLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadDashboardData = async () => {
      try {
        setLoading(true);
        const [studentsRes, logsRes, workoutsRes] = await Promise.all([
          api.get('/students'),
          api.get('/workouts/recent-logs?days=14').catch(() => ({ data: [] })),
          api.get('/workouts').catch(() => ({ data: [] })),
        ]);
        const studentsData = studentsRes.data;
        setStudents(Array.isArray(studentsData) ? studentsData : (studentsData?.students ?? []));
        setRecentLogs(Array.isArray(logsRes.data) ? logsRes.data : []);
        const workoutsList = Array.isArray(workoutsRes.data) ? workoutsRes.data : [];
        setWorkouts(workoutsList);
      } catch (error) {
        console.error('Erro ao carregar dados:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDashboardData();
  }, []);

  // Calcular estatísticas
  const totalAlunos = students.length;

  const greetingKey = useMemo(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return 'greetingMorning';
    if (hour >= 12 && hour < 18) return 'greetingAfternoon';
    return 'greetingEvening';
  }, []);

  const dashboardData = useMemo(() => {
    const now = new Date();
    const todayKey = toDateKeyBR(now);
    const thisWeekKeys: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      thisWeekKeys.push(toDateKeyBR(d));
    }
    const keyToLog = (log: RecentLogItem) =>
      typeof log.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(log.date.trim())
        ? log.date.trim()
        : toDateKeyBR(log.date);
    const todayDayOfWeek = DAYS_OF_WEEK[new Date(`${todayKey}T12:00:00`).getDay()];
    const workoutsToday = workouts.filter((w) => w.dayOfWeek === todayDayOfWeek);
    const studentIdsToday = [...new Set(workoutsToday.map((w) => w.studentId))];
    const workoutIdsToday = new Set(workoutsToday.map((w) => w.id));
    const completedTodayByStudent = new Set<string>();
    recentLogs.forEach((log) => {
      if (keyToLog(log) === todayKey && workoutIdsToday.has(log.workout.id)) {
        completedTodayByStudent.add(log.student.id);
      }
    });
    const whoTrainsToday = studentIdsToday.map((id) => {
      const student = students.find((s) => s.id === id);
      return {
        id,
        name: student?.name ?? t('common.student'),
        phone: student?.phone,
        completed: completedTodayByStudent.has(id),
      };
    });
    const thisWeekByStudent: Record<string, number> = {};
    let weekSessions = 0;
    recentLogs.forEach((log) => {
      if (!thisWeekKeys.includes(keyToLog(log))) return;
      const id = log.student.id;
      thisWeekByStudent[id] = (thisWeekByStudent[id] ?? 0) + 1;
      weekSessions += 1;
    });
    const top3 = Object.entries(thisWeekByStudent)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, count]) => ({
        id,
        count,
        name:
          students.find((s) => s.id === id)?.name ??
          recentLogs.find((l) => l.student.id === id)?.student?.name ??
          t('common.student'),
      }));
    const maxTopCount = top3[0]?.count ?? 1;
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const logsLast24h = recentLogs.filter((log) => new Date(log.date) >= last24h);
    const todayCompleted = whoTrainsToday.filter((s) => s.completed).length;
    const todayTotal = whoTrainsToday.length;

    return {
      whoTrainsToday,
      top3,
      maxTopCount,
      logsLast24h,
      weekSessions,
      todayCompleted,
      todayTotal,
    };
  }, [students, workouts, recentLogs, t]);

  if (loading) {
    return (
      <div className="w-full flex items-center justify-center py-20">
        <div className="animate-spin w-12 h-12 border-4 border-accent-500 border-t-transparent rounded-full"></div>
      </div>
    );
  }
  
  return (
    <div className="personal-home w-full">
      <section className="personal-home-hero">
        <div className="personal-home-hero__mesh" aria-hidden />
        <div className="personal-home-hero__grid" aria-hidden />
        <div className="personal-home-hero__content">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="personal-home-hero__eyebrow">{t('personal.dashboardCommand')}</p>
              <h2 className="personal-home-hero__title">
                {t(`personal.${greetingKey}`, { name: user?.name?.split(' ')[0] || '' })}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {isPro && (
                <span className="rounded-full bg-amber-400/20 p-2 text-amber-300" title={t('personal.profile.proPlanTitle')}>
                  <Crown className="h-4 w-4" />
                </span>
              )}
              <button
                type="button"
                onClick={() => navigate('/personal/estatisticas-alunos')}
                className="personal-home-cta"
                title={t('personal.studentStats.viewDetailsLong')}
              >
                {t('personal.studentStats.viewDetails')}
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="personal-home-metrics">
            <div className="personal-home-metric">
              <div className="personal-home-metric__icon">
                <Users className="h-3.5 w-3.5" />
              </div>
              <p className="personal-home-metric__value">{totalAlunos}</p>
              <p className="personal-home-metric__label">{t('personal.activeStudents')}</p>
            </div>
            <div className="personal-home-metric">
              <div className="personal-home-metric__icon">
                <Calendar className="h-3.5 w-3.5" />
              </div>
              <p className="personal-home-metric__value">{dashboardData.todayTotal}</p>
              <p className="personal-home-metric__label">{t('personal.scheduledToday')}</p>
            </div>
            <div className="personal-home-metric">
              <div className="personal-home-metric__icon">
                <TrendingUp className="h-3.5 w-3.5" />
              </div>
              <p className="personal-home-metric__value">{dashboardData.weekSessions}</p>
              <p className="personal-home-metric__label">{t('personal.weekSessions')}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="personal-home-bento">
        <section className="personal-home-panel lg:col-span-7">
          <div className="personal-home-panel__head">
            <div>
              <h3 className="personal-home-panel__title">{t('personal.whoTrainsToday')}</h3>
            </div>
            {dashboardData.todayTotal > 0 && (
              <span className="personal-home-panel__badge">
                {t('personal.todayProgress', {
                  done: dashboardData.todayCompleted,
                  total: dashboardData.todayTotal,
                })}
              </span>
            )}
          </div>
          <div className="personal-home-panel__body">
            {dashboardData.whoTrainsToday.length === 0 ? (
              <div className="personal-home-empty">{t('personal.noWorkoutToday')}</div>
            ) : (
              <ul className="space-y-2">
                {dashboardData.whoTrainsToday.map(({ id, name, phone, completed }) => (
                  <li key={id} className="personal-home-row">
                    <div className="personal-home-row__avatar">{name.charAt(0).toUpperCase()}</div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`personal-home-row__status ${
                          completed ? 'personal-home-row__status--done' : 'personal-home-row__status--pending'
                        }`}
                      >
                        {completed ? t('common.completed') : t('common.pending')}
                      </span>
                      {!completed && phone && (
                        <a
                          href={`https://wa.me/55${phone.replace(/\D/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-emerald-500 p-2 text-white transition-colors hover:bg-emerald-600"
                          title={t('personal.whatsappReminder')}
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="personal-home-panel lg:col-span-5">
          <div className="personal-home-panel__head">
            <div>
              <h3 className="personal-home-panel__title">{t('personal.topStudents')}</h3>
            </div>
            <span className="personal-home-panel__top-badge">
              <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {t('personal.topThreeBadge')}
            </span>
          </div>
          <div className="personal-home-panel__body">
            {dashboardData.top3.length === 0 ? (
              <div className="personal-home-empty">{t('personal.noCompletionsWeek')}</div>
            ) : (
              <ul className="space-y-3">
                {dashboardData.top3.map(({ id, name, count }, i) => (
                  <li key={id}>
                    <div className="flex items-center gap-3">
                      <span className="personal-home-rank">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
                        <p className="text-[11px] font-medium text-orange-600">
                          {count} {t(count === 1 ? 'personal.workout_one' : 'personal.workout_other')}
                        </p>
                      </div>
                    </div>
                    <div className="personal-home-rank-bar ml-10">
                      <div
                        className="personal-home-rank-bar__fill"
                        style={{ width: `${Math.round((count / dashboardData.maxTopCount) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="personal-home-panel lg:col-span-12">
          <div className="personal-home-panel__head">
            <div>
              <h3 className="personal-home-panel__title">{t('personal.recentActivity')}</h3>
            </div>
            <div className="flex items-center gap-1.5 rounded-full bg-orange-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-orange-700">
              <Zap className="h-3 w-3" />
              24h
            </div>
          </div>
          <div className="personal-home-panel__body">
            {dashboardData.logsLast24h.length === 0 ? (
              <div className="personal-home-empty">
                <Dumbbell className="mx-auto mb-3 h-8 w-8 text-slate-300" />
                {t('personal.noActivity24h')}
              </div>
            ) : (
              <div className="max-h-[42vh] overflow-y-auto pr-1">
                <ul className="space-y-1">
                  {dashboardData.logsLast24h.map((log) => (
                    <li key={log.id} className="personal-home-feed-item">
                      <div className="personal-home-feed-item__rail" aria-hidden>
                        <span className="personal-home-feed-item__line" />
                        <span className="personal-home-feed-item__dot" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900">
                          {t('personal.completedWorkout', {
                            name: log.student?.name,
                            workout: log.workout?.name,
                          })}
                        </p>
                        <p className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                          {new Date(log.date).toLocaleDateString(appLocaleToDateLocale(i18n.language), {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

type SubscriptionInfo = {
  maxStudentsAllowed: number;
  currentCount: number;
  atLimit: boolean;
  canAddMore: boolean;
};

function AlunosPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);
  const [studentToEdit, setStudentToEdit] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingBlockId, setTogglingBlockId] = useState<string | null>(null);

  const handleToggleTrainingBlock = async (student: Student, blocked: boolean) => {
    try {
      setTogglingBlockId(student.id);
      await api.patch(`/students/${student.id}/training-block`, { isTrainingBlocked: blocked });
      setStudents((prev) =>
        prev.map((s) => (s.id === student.id ? { ...s, isTrainingBlocked: blocked } : s))
      );
    } catch (error) {
      console.error('Erro ao alterar bloqueio:', error);
      alert(t('errors.updateBlock'));
    } finally {
      setTogglingBlockId(null);
    }
  };

  // Carregar alunos
  const loadStudents = async () => {
    try {
      setLoading(true);
      const response = await api.get('/students');
      const data = response.data;
      const list = Array.isArray(data) ? data : (data?.students ?? []);
      setStudents(list);
      if (data?.subscription) setSubscription(data.subscription);
      else setSubscription({ maxStudentsAllowed: 2, currentCount: list.length, atLimit: list.length >= 2, canAddMore: list.length < 2 });
    } catch (error) {
      console.error('Erro ao carregar alunos:', error);
    } finally {
      setLoading(false);
    }
  };

  // Deletar aluno
  const handleDeleteStudent = async () => {
    if (!studentToDelete) return;

    try {
      setDeleting(true);
      await api.delete(`/students/${studentToDelete.id}`);
      setStudentToDelete(null);
      loadStudents();
    } catch (error) {
      console.error('Erro ao deletar aluno:', error);
      alert(t('errors.deleteStudent'));
    } finally {
      setDeleting(false);
    }
  };

  useEffect(() => {
    loadStudents();
  }, []);

  return (
    <div className="w-full">
      <PersonalSubpageHeader
        title={t('personal.studentsTitle')}
        subtitle={t('personal.studentsSubtitle')}
      />

      {/* Lista de Alunos ou Empty State */}
      {loading ? (
        <div className="card-modern p-12 text-center">
          <div className="animate-spin w-12 h-12 border-4 border-accent-500 border-t-transparent rounded-full mx-auto"></div>
          <p className="text-dark-500 mt-4">{t('personal.loadingStudents')}</p>
        </div>
      ) : (students?.length || 0) === 0 ? (
        <div className="card-modern p-6 md:p-12 text-center">
          <div className="w-16 h-16 md:w-20 md:h-20 bg-gradient-to-br from-dark-100 to-dark-200 rounded-xl md:rounded-2xl flex items-center justify-center mx-auto mb-4 md:mb-6">
            <Users className="w-8 h-8 md:w-10 md:h-10 text-dark-400" />
          </div>
          <h3 className="text-lg md:text-2xl font-display font-bold text-dark-900 mb-2 md:mb-3">
            {t('personal.emptyStudentsTitle')}
          </h3>
          <p className="text-dark-500 mb-6 md:mb-8 max-w-md mx-auto text-sm md:text-lg">
            {t('personal.emptyStudentsDesc')}
          </p>
          {subscription?.atLimit && (
            <p className="text-amber-600 text-sm mb-3">{t('personal.freeLimitBanner')}</p>
          )}
          <button 
            onClick={() => !subscription?.atLimit && setShowAddModal(true)}
            disabled={subscription?.atLimit}
            className="btn-primary inline-flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4 md:w-5 md:h-5" />
            {t('personal.addFirstStudent')}
          </button>
        </div>
      ) : (
        <div className="card-modern p-4 md:p-6">
          {subscription?.atLimit && (
            <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              {t('personal.freeLimitInfo', { count: subscription.maxStudentsAllowed })}
            </div>
          )}
          <div className="flex justify-between items-center mb-4 md:mb-6">
            <h3 className="text-xl md:text-2xl font-display font-bold text-dark-900">
              {t('personal.myStudents', { count: students?.length || 0 })}
            </h3>
            <button 
              onClick={() => !subscription?.atLimit && setShowAddModal(true)}
              disabled={subscription?.atLimit}
              className="btn-primary inline-flex items-center gap-2 text-sm md:text-base disabled:opacity-60 disabled:cursor-not-allowed"
              title={subscription?.atLimit ? t('errors.studentLimitTooltip') : undefined}
            >
              <Plus className="w-4 h-4" />
              {t('personal.newStudent')}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {students.map((student) => (
              <StudentCard 
                key={student.id} 
                student={student}
                personalId={user?.id ?? ''}
                togglingBlock={togglingBlockId === student.id}
                onToggleTrainingBlock={(blocked) => handleToggleTrainingBlock(student, blocked)}
                onEdit={() => setStudentToEdit(student)}
                onDelete={() => setStudentToDelete(student)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Modal de Adicionar Aluno */}
      {showAddModal && (
        <AddStudentModal
          onClose={() => setShowAddModal(false)}
          onSuccess={() => {
            setShowAddModal(false);
            loadStudents();
          }}
        />
      )}

      {/* Modal de Editar Aluno */}
      {studentToEdit && (
        <EditStudentModal
          student={studentToEdit}
          onClose={() => setStudentToEdit(null)}
          onSuccess={() => {
            setStudentToEdit(null);
            loadStudents();
          }}
        />
      )}

      {/* Modal de Confirmar Exclusão */}
      {studentToDelete && (
        <DeleteConfirmModal
          student={studentToDelete}
          onClose={() => setStudentToDelete(null)}
          onConfirm={handleDeleteStudent}
          deleting={deleting}
        />
      )}
    </div>
  );
}

function StudentTrainingDaysBadges({
  trainingDays,
  className = 'mt-3',
  tone = 'accent',
}: {
  trainingDays: string[];
  className?: string;
  tone?: 'blue' | 'accent';
}) {
  const dayShortMap = useWeekdayShortMap();

  if (!trainingDays.length) return null;

  const badgeClass =
    tone === 'accent'
      ? 'bg-accent-50 text-accent-700'
      : 'bg-blue-50 text-blue-700';

  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {trainingDays.map((day) => (
        <span
          key={day}
          className={`px-2 py-1 text-[10px] font-semibold rounded-md leading-tight ${badgeClass}`}
        >
          {dayShortMap[day as keyof typeof dayShortMap] || day}
        </span>
      ))}
    </div>
  );
}

function StudentCard({
  student,
  personalId,
  onEdit,
  onDelete,
  onToggleTrainingBlock,
  togglingBlock,
}: {
  student: Student;
  personalId: string;
  onEdit: () => void;
  onDelete: () => void;
  onToggleTrainingBlock: (blocked: boolean) => void;
  togglingBlock: boolean;
}) {
  const { t } = useTranslation();
  const [codeCopied, setCodeCopied] = useState(false);
  const paymentLabel = formatPaymentDueDay(student.paymentDueDay);

  const copyCode = () => {
    navigator.clipboard.writeText(student.accessCode);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
  };

  const shareLoginLink = () => {
    const baseUrl = import.meta.env.VITE_APP_URL || window.location.origin;
    const url = `${baseUrl.replace(/\/$/, '')}/vincular?personal_id=${encodeURIComponent(personalId)}`;
    const text = t('personal.studentCard.shareMessage', {
      name: student.name.split(' ')[0],
      url,
      code: student.accessCode,
    });
    const onlyDigits = student.phone?.replace(/\D/g, '') ?? '';
    const phoneWithCountry = onlyDigits.startsWith('55') ? onlyDigits : `55${onlyDigits}`;
    const hasValidPhone = phoneWithCountry.length >= 12; // 55 + DDD + número
    const whatsappUrl = hasValidPhone
      ? `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(text)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="card-modern p-4 md:p-6 hover:shadow-strong transition-all duration-300 flex flex-col">
      {/* Avatar + ações em uma barra compacta */}
      <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-dark-100">
        <div className="w-9 h-9 md:w-10 md:h-10 bg-gradient-accent rounded-lg flex items-center justify-center text-white font-bold text-sm md:text-base shrink-0">
          {student.name.charAt(0).toUpperCase()}
        </div>
        <div className="flex items-center gap-0.5">
          <button
            onClick={copyCode}
            className="flex items-center gap-1 px-2 py-1 bg-accent-50 text-accent-700 rounded-md hover:bg-accent-100 transition-colors text-xs font-semibold"
            title={t('personal.studentCard.copyAccessCode')}
          >
            {codeCopied ? (
              <>
                <Check className="w-3 h-3" />
                {t('common.copied')}
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                {student.accessCode}
              </>
            )}
          </button>
          <button
            onClick={onEdit}
            className="p-1.5 text-blue-500 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
            title={t('personal.studentCard.editStudent')}
          >
            <Pen className="w-3 h-3" />
          </button>
          <button
            onClick={shareLoginLink}
            className="p-1.5 text-emerald-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
            title={t('personal.studentCard.shareWhatsapp')}
          >
            <MessageCircle className="w-3 h-3" />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
            title={t('personal.studentCard.deleteStudent')}
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Dados do aluno */}
      <h4 className="text-base font-bold text-dark-900 mb-2 truncate" title={student.name}>
        {student.name}
        {student.workoutProgramAdjustmentPending && (
          <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold align-middle">
            <AlertTriangle className="w-3 h-3" />
            {t('personal.studentCard.programAdjustmentPending')}
          </span>
        )}
      </h4>
      {student.email && (
        <p className="text-sm text-dark-500 mb-1">{student.email}</p>
      )}
      {student.phone && (
        <p className="text-sm text-dark-500 mb-3">{student.phone}</p>
      )}
      {student.trainingDays && student.trainingDays.length > 0 && (
        <StudentTrainingDaysBadges trainingDays={student.trainingDays} />
      )}

      <div className="mt-4 pt-3 border-t border-dark-100 space-y-2">
        {paymentLabel && (
          <div className="flex items-center gap-1.5 text-xs text-dark-600">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>{t('personal.studentCard.payment', { label: paymentLabel })}</span>
          </div>
        )}
        {student.isTrainingBlocked && (
          <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-red-50 text-red-700 text-xs font-semibold">
            <Lock className="w-3.5 h-3.5" />
            {t('personal.studentCard.workoutBlocked')}
          </div>
        )}
        <button
          type="button"
          onClick={() => onToggleTrainingBlock(!student.isTrainingBlocked)}
          disabled={togglingBlock}
          className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold transition-colors disabled:opacity-60 ${
            student.isTrainingBlocked
              ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
              : 'bg-red-50 text-red-700 hover:bg-red-100 border border-red-200'
          }`}
        >
          {togglingBlock ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : student.isTrainingBlocked ? (
            <Unlock className="w-4 h-4" />
          ) : (
            <Lock className="w-4 h-4" />
          )}
          {student.isTrainingBlocked ? t('common.unblockWorkout') : t('common.blockWorkout')}
        </button>
      </div>
    </div>
  );
}

type BodyMeasureFieldKey =
  | 'weight'
  | 'height'
  | 'bodyFatPercent'
  | 'muscleMassPercent'
  | 'chestCm'
  | 'waistCm'
  | 'hipCm'
  | 'rightArmCm'
  | 'leftArmCm'
  | 'rightThighCm'
  | 'leftThighCm'
  | 'rightCalfCm'
  | 'leftCalfCm';

const BODY_MEASURE_FIELDS: {
  key: BodyMeasureFieldKey;
  step: string;
  placeholder: string;
  max?: number;
}[] = [
  { key: 'weight', step: '0.1', placeholder: '75.5' },
  { key: 'height', step: '0.1', placeholder: '175' },
  { key: 'bodyFatPercent', step: '0.1', placeholder: '18', max: 100 },
  { key: 'muscleMassPercent', step: '0.1', placeholder: '42', max: 100 },
  { key: 'chestCm', step: '0.1', placeholder: '100' },
  { key: 'waistCm', step: '0.1', placeholder: '80' },
  { key: 'hipCm', step: '0.1', placeholder: '95' },
  { key: 'rightArmCm', step: '0.1', placeholder: '35' },
  { key: 'leftArmCm', step: '0.1', placeholder: '35' },
  { key: 'rightThighCm', step: '0.1', placeholder: '55' },
  { key: 'leftThighCm', step: '0.1', placeholder: '55' },
  { key: 'rightCalfCm', step: '0.1', placeholder: '38' },
  { key: 'leftCalfCm', step: '0.1', placeholder: '38' },
];

function emptyBodyMeasures(): Record<BodyMeasureFieldKey, string> {
  return Object.fromEntries(BODY_MEASURE_FIELDS.map(({ key }) => [key, ''])) as Record<
    BodyMeasureFieldKey,
    string
  >;
}

function measureToFormValue(value?: number | null): string {
  return value != null ? String(value) : '';
}

function parseOptionalMeasure(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = parseFloat(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function buildBodyMeasuresPayload(formData: StudentFormData, emptyAsNull = false) {
  return Object.fromEntries(
    BODY_MEASURE_FIELDS.map(({ key }) => {
      const trimmed = formData[key].trim();
      if (!trimmed) return [key, emptyAsNull ? null : undefined];
      const parsed = parseOptionalMeasure(formData[key]);
      return [key, parsed ?? (emptyAsNull ? null : undefined)];
    })
  ) as Record<BodyMeasureFieldKey, number | null | undefined>;
}

function studentToFormMeasures(student: Student): Record<BodyMeasureFieldKey, string> {
  return Object.fromEntries(
    BODY_MEASURE_FIELDS.map(({ key }) => [key, measureToFormValue(student[key as keyof Student] as number | null | undefined)])
  ) as Record<BodyMeasureFieldKey, string>;
}

type StudentFormData = {
  name: string;
  email: string;
  phone: string;
  birthDate: string;
  trainingDays: string[];
  paymentDueDay: string;
} & Record<BodyMeasureFieldKey, string>;

function StudentFormFields({
  formData,
  setFormData,
  daysOfWeek,
  toggleDay,
  paymentHintKey = 'paymentDueDayHint',
}: {
  formData: StudentFormData;
  setFormData: React.Dispatch<React.SetStateAction<StudentFormData>>;
  daysOfWeek: ReturnType<typeof useWeekdayOptions>;
  toggleDay: (day: string) => void;
  paymentHintKey?: 'paymentDueDayHint' | 'paymentDueDayHintShort';
}) {
  const { t } = useTranslation();

  return (
    <>
      <section className="student-form-section">
        <h4 className="student-form-section__title">{t('personal.studentForm.personalData')}</h4>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-dark-700 mb-2">
              {t('personal.studentForm.fullName')}
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="input-modern"
              placeholder={t('personal.studentForm.fullNamePlaceholder')}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-dark-700 mb-2">
                {t('personal.studentForm.email')}
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="input-modern"
                placeholder={t('personal.studentForm.emailPlaceholder')}
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-dark-700 mb-2">
                {t('personal.studentForm.phone')}
              </label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="input-modern"
                placeholder={t('personal.studentForm.phonePlaceholder')}
              />
            </div>
          </div>

          <div className="sm:max-w-xs">
            <label className="block text-sm font-semibold text-dark-700 mb-2">
              {t('personal.studentForm.birthDate')}
            </label>
            <BrDateInput
              value={formData.birthDate}
              onChange={(birthDate) => setFormData({ ...formData, birthDate })}
              placeholder={t('common.datePlaceholder')}
              aria-label={t('personal.studentForm.birthDate')}
            />
          </div>
        </div>
      </section>

      <section className="student-form-section">
        <h4 className="student-form-section__title">{t('personal.studentForm.anthropometricData')}</h4>
        <div className="student-form-section__scroll">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {BODY_MEASURE_FIELDS.map(({ key, step, placeholder, max }) => (
              <div key={key}>
                <label className="block text-sm font-semibold text-dark-700 mb-2">
                  {t(`personal.studentForm.${key}`)}
                </label>
                <input
                  type="number"
                  step={step}
                  min={0}
                  max={max}
                  value={formData[key]}
                  onChange={(e) => setFormData({ ...formData, [key]: e.target.value })}
                  className="input-modern"
                  placeholder={placeholder}
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-semibold text-dark-700 mb-2">
            {t('personal.studentForm.paymentDueDay')}
          </label>
          <input
            type="number"
            min={1}
            max={31}
            value={formData.paymentDueDay}
            onChange={(e) => setFormData({ ...formData, paymentDueDay: e.target.value })}
            className="input-modern w-full sm:max-w-[10rem]"
            placeholder={t('personal.studentForm.paymentDueDayPlaceholder')}
          />
          <p className="text-xs text-dark-500 mt-1.5">{t(`personal.studentForm.${paymentHintKey}`)}</p>
        </div>

        <div>
          <label className="student-form-section__title block">
            {t('personal.studentForm.trainingDays')}
          </label>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {daysOfWeek.map((day) => (
              <button
                key={day.value}
                type="button"
                onClick={() => toggleDay(day.value)}
                className={`px-2 py-2 sm:px-4 sm:py-2.5 rounded-lg font-semibold text-xs sm:text-sm transition-all ${
                  formData.trainingDays.includes(day.value)
                    ? 'bg-gradient-accent text-white shadow-medium'
                    : 'bg-dark-50 text-dark-600 hover:bg-dark-100'
                }`}
              >
                <span className="sm:hidden">{day.short}</span>
                <span className="hidden sm:inline">{day.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function AddStudentModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const { t } = useTranslation();
  const daysOfWeek = useWeekdayOptions(true);
  const [formData, setFormData] = useState<StudentFormData>({
    name: '',
    email: '',
    phone: '',
    birthDate: '',
    ...emptyBodyMeasures(),
    trainingDays: [],
    paymentDueDay: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [newStudent, setNewStudent] = useState<Student | null>(null);

  const toggleDay = (day: string) => {
    setFormData(prev => ({
      ...prev,
      trainingDays: prev.trainingDays.includes(day)
        ? prev.trainingDays.filter(d => d !== day)
        : [...prev.trainingDays, day]
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const paymentDueDay = formData.paymentDueDay ? parseInt(formData.paymentDueDay, 10) : undefined;
      const payload = {
        name: formData.name,
        email: formData.email || undefined,
        phone: formData.phone || undefined,
        birthDate: formData.birthDate || undefined,
        ...buildBodyMeasuresPayload(formData),
        trainingDays: formData.trainingDays,
        paymentDueDay: paymentDueDay && paymentDueDay >= 1 && paymentDueDay <= 31 ? paymentDueDay : undefined,
      };

      const response = await api.post('/students', payload);
      setNewStudent(response.data);
    } catch (err: any) {
      const data = err.response?.data;
      if (err.response?.status === 403 && data?.code === 'SUBSCRIPTION_LIMIT') {
        setError(data?.error || t('errors.subscriptionLimit'));
      } else {
        setError(data?.error || t('errors.createStudent'));
      }
      setLoading(false);
    }
  };

  if (newStudent) {
    return (
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fadeIn">
        <div className="bg-white rounded-2xl shadow-strong max-w-md w-full p-8 animate-scaleIn">
          <div className="text-center">
            <div className="w-20 h-20 bg-gradient-accent rounded-2xl flex items-center justify-center mx-auto mb-6">
              <Check className="w-10 h-10 text-white" />
            </div>
            <h3 className="text-2xl font-display font-bold text-dark-900 mb-2">
              {t('personal.addStudent.successTitle')}
            </h3>
            <p className="text-dark-500 mb-6">
              {t('personal.addStudent.successDesc', { name: newStudent.name })}
            </p>
            <div className="bg-gradient-to-br from-accent-50 to-accent-100 rounded-xl p-6 mb-6">
              <p className="text-sm text-dark-600 mb-2 font-medium">{t('personal.addStudent.accessCodeLabel')}</p>
              <p className="text-4xl font-display font-bold text-accent-600 tracking-wider">
                {newStudent.accessCode}
              </p>
            </div>
            <button
              onClick={() => {
                navigator.clipboard.writeText(newStudent.accessCode);
                onSuccess();
              }}
              className="btn-primary w-full mb-3 inline-flex items-center justify-center gap-2"
            >
              <Copy className="w-5 h-5 shrink-0" />
              {t('personal.addStudent.copyAndClose')}
            </button>
            <button
              onClick={onSuccess}
              className="w-full px-6 py-3 text-dark-600 hover:bg-dark-50 rounded-xl transition-colors"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <ModalPortal>
      <div className="modal-overlay">
        <div className="modal-panel">
          <div className="modal-panel-header">
            <h3 className="modal-title">{t('personal.addStudent.title')}</h3>
            <button
              onClick={onClose}
              className="shrink-0 p-2 text-dark-400 hover:text-dark-900 hover:bg-dark-100 rounded-lg transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="modal-panel-body">
            <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">
              {error}
            </div>
          )}

          <StudentFormFields
            formData={formData}
            setFormData={setFormData}
            daysOfWeek={daysOfWeek}
            toggleDay={toggleDay}
          />

          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 border-2 border-dark-200 text-dark-700 font-semibold rounded-xl hover:bg-dark-50 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={loading || !formData.name}
              className="flex-1 btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? t('common.creating') : t('personal.createStudent')}
            </button>
          </div>
            </form>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

function EditStudentModal({ student, onClose, onSuccess }: { student: Student; onClose: () => void; onSuccess: () => void }) {
  const { t } = useTranslation();
  const daysOfWeek = useWeekdayOptions(true);
  const [formData, setFormData] = useState<StudentFormData>({
    name: student.name,
    email: student.email || '',
    phone: student.phone || '',
    birthDate: '',
    ...studentToFormMeasures(student),
    trainingDays: student.trainingDays || [],
    paymentDueDay: student.paymentDueDay != null ? String(student.paymentDueDay) : '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const toggleDay = (day: string) => {
    setFormData(prev => ({
      ...prev,
      trainingDays: prev.trainingDays.includes(day)
        ? prev.trainingDays.filter(d => d !== day)
        : [...prev.trainingDays, day]
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const paymentDueDay = formData.paymentDueDay ? parseInt(formData.paymentDueDay, 10) : null;
      const payload = {
        name: formData.name,
        email: formData.email || undefined,
        phone: formData.phone || undefined,
        birthDate: formData.birthDate || undefined,
        ...buildBodyMeasuresPayload(formData, true),
        trainingDays: formData.trainingDays,
        paymentDueDay:
          paymentDueDay && paymentDueDay >= 1 && paymentDueDay <= 31 ? paymentDueDay : null,
      };
      await api.put(`/students/${student.id}`, payload);
      onSuccess();
    } catch (err: any) {
      setError(err.response?.data?.error || t('errors.updateStudent'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal>
      <div className="modal-overlay">
        <div className="modal-panel">
          <div className="modal-panel-header">
            <h3 className="modal-title">{t('personal.editStudent.title')}</h3>
            <button onClick={onClose} className="shrink-0 p-2 text-dark-400 hover:text-dark-900 hover:bg-dark-100 rounded-lg transition-colors">
              <X className="w-6 h-6" />
            </button>
          </div>
          <div className="modal-panel-body">
            <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">{error}</div>
          )}
          <StudentFormFields
            formData={formData}
            setFormData={setFormData}
            daysOfWeek={daysOfWeek}
            toggleDay={toggleDay}
            paymentHintKey="paymentDueDayHintShort"
          />
          {(student.medicalConditionNote || student.medicalReportUrl) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 space-y-2">
              <p className="text-sm font-semibold text-amber-900">{t('personal.studentMedical.title')}</p>
              {student.medicalConditionNote && (
                <p className="text-sm text-amber-950 whitespace-pre-line">{student.medicalConditionNote}</p>
              )}
              {student.medicalReportUrl && (
                <a
                  href={resolveAssetUrl(student.medicalReportUrl) || student.medicalReportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-700 hover:text-accent-800"
                >
                  <FileText className="h-4 w-4" />
                  {t('personal.studentMedical.viewReport')}
                </a>
              )}
            </div>
          )}
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 px-6 py-3 border-2 border-dark-200 text-dark-700 font-semibold rounded-xl hover:bg-dark-50 transition-colors">{t('common.cancel')}</button>
            <button type="submit" disabled={loading || !formData.name} className="flex-1 btn-primary disabled:opacity-50 disabled:cursor-not-allowed">{loading ? t('common.saving') : t('common.saveChanges')}</button>
          </div>
            </form>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

function DeleteConfirmModal({ 
  student, 
  onClose, 
  onConfirm, 
  deleting 
}: { 
  student: Student; 
  onClose: () => void; 
  onConfirm: () => void; 
  deleting: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-strong max-w-md w-full p-8 animate-scaleIn">
        <div className="text-center">
          <div className="w-20 h-20 bg-red-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <AlertTriangle className="w-10 h-10 text-red-600" />
          </div>
          <h3 className="text-2xl font-display font-bold text-dark-900 mb-2">
            {t('personal.deleteStudent.title')}
          </h3>
          <p className="text-dark-500 mb-2">
            {t('personal.deleteStudent.confirm', { name: student.name })}
          </p>
          <p className="text-sm text-dark-400 mb-6">
            {t('personal.deleteStudent.warning')}
          </p>
          
          <div className="flex gap-3">
            <button
              onClick={onClose}
              disabled={deleting}
              className="flex-1 px-6 py-3 border-2 border-dark-200 text-dark-700 font-semibold rounded-xl hover:bg-dark-50 transition-colors disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={onConfirm}
              disabled={deleting}
              className="flex-1 px-6 py-3 bg-red-600 text-white font-semibold rounded-xl hover:bg-red-700 transition-colors disabled:opacity-50"
            >
              {deleting ? t('common.deleting') : t('common.delete')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ExerciseLibraryPanel({
  workouts,
  students,
  expandedKey,
  onToggleExpand,
  search,
  onSearchChange,
  studentFilter,
  onStudentFilterChange,
}: {
  workouts: Workout[];
  students: Student[];
  expandedKey: string | null;
  onToggleExpand: (key: string) => void;
  search: string;
  onSearchChange: (value: string) => void;
  studentFilter: string;
  onStudentFilterChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const catalog = useMemo(() => buildExerciseCatalog(workouts), [workouts]);
  const filteredExercises = useMemo(
    () => filterExerciseCatalog(catalog, search, studentFilter, workouts),
    [catalog, search, studentFilter, workouts]
  );

  return (
    <div className="space-y-4">
      <div className="card-modern p-4 md:p-6">
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-gradient-accent text-white flex items-center justify-center shrink-0 shadow-medium">
            <Dumbbell className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-display font-bold text-dark-900">
              {t('personal.workouts.exerciseLibrarySectionTitle')}
            </h3>
            <p className="text-sm text-dark-500 mt-0.5">
              {t('personal.workouts.exerciseLibrarySectionDesc')}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 flex items-center gap-2.5 input-modern px-3 py-2.5 md:px-4 md:py-3 focus-within:border-accent-500 focus-within:ring-4 focus-within:ring-accent-500/15">
            <Search className="w-4 h-4 text-dark-400 shrink-0 pointer-events-none" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('personal.workouts.exerciseLibrarySearchPlaceholder')}
              className="flex-1 min-w-0 bg-transparent border-0 outline-none p-0 text-sm md:text-base font-medium text-dark-900 placeholder:text-dark-400"
            />
          </div>
          <div className="sm:w-56">
            <CustomSelect
              value={studentFilter}
              onChange={onStudentFilterChange}
              options={[
                { value: '', label: t('personal.workouts.libraryFilterAllStudents') },
                ...students.map((s) => ({ value: s.id, label: s.name })),
              ]}
              placeholder={t('personal.workouts.libraryFilterAllStudents')}
              aria-label={t('personal.workouts.libraryFilterAllStudents')}
            />
          </div>
        </div>
      </div>

      {filteredExercises.length === 0 ? (
        <div className="card-modern p-8 md:p-12 text-center">
          <div className="w-16 h-16 bg-dark-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Dumbbell className="w-8 h-8 text-dark-400" />
          </div>
          <h4 className="text-lg font-display font-bold text-dark-900 mb-2">
            {t('personal.workouts.exerciseLibraryEmpty')}
          </h4>
          <p className="text-dark-500 text-sm max-w-md mx-auto">
            {t('personal.workouts.exerciseLibraryEmptyHint')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredExercises.map((exercise) => {
            const isExpanded = expandedKey === exercise.key;

            return (
              <div key={exercise.key} className="card-modern overflow-hidden">
                <div className="p-4 md:p-5">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleExpand(exercise.key)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <h4 className="font-display font-bold text-dark-900">{exercise.name}</h4>
                      <p className="text-sm text-dark-600 mt-1">
                        {t('personal.workouts.setsRepsSummary', {
                          sets: exercise.sets,
                          reps: exercise.reps,
                        })}
                        {exercise.rest ? ` · ${t('personal.workouts.restSummary', { rest: exercise.rest })}` : ''}
                        {exercise.weight ? ` · ${exercise.weight}` : ''}
                      </p>
                      <p className="text-xs text-dark-500 mt-2">
                        {t('personal.workouts.exerciseLibraryUsage', { count: exercise.usageCount })}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleExpand(exercise.key)}
                      className="p-2 text-dark-500 hover:text-dark-900 hover:bg-dark-100 rounded-lg transition-colors shrink-0"
                      title={isExpanded ? t('personal.workouts.hideDetails') : t('personal.workouts.showDetails')}
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 md:px-5 pb-4 md:pb-5 border-t border-dark-100 pt-4 space-y-3">
                    {exercise.notes && (
                      <p className="text-sm text-dark-600">{exercise.notes}</p>
                    )}
                    <p className="text-sm text-dark-500">
                      {t('personal.workouts.exerciseLibraryUsedIn', {
                        names: exercise.workoutNames.join(', '),
                      })}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StudentWorkoutProgramPanel({
  student,
  onRefresh,
}: {
  student: Student;
  onRefresh: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = appLocaleToDateLocale(i18n.language);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setStartDate(toDateInputValue(student.workoutProgramStartDate));
    setEndDate(toDateInputValue(student.workoutProgramEndDate));
    setError('');
    const currentStatus = getWorkoutProgramStatus(
      student.workoutProgramStartDate,
      student.workoutProgramEndDate
    );
    setExpanded(
      !student.workoutProgramStartDate && !student.workoutProgramEndDate
        ? true
        : currentStatus === 'expired'
    );
  }, [student.id, student.workoutProgramStartDate, student.workoutProgramEndDate]);

  const status = getWorkoutProgramStatus(student.workoutProgramStartDate, student.workoutProgramEndDate);
  const summaryEndDate = endDate || student.workoutProgramEndDate;
  const summaryEndBr = summaryEndDate ? isoToBrDate(summaryEndDate) : '';

  const handleSave = async () => {
    if (startDate && endDate && endDate < startDate) {
      setError(t('personal.workouts.programInvalidRange'));
      return;
    }
    try {
      setSaving(true);
      setError('');
      await api.put(`/students/${student.id}`, {
        workoutProgramStartDate: startDate || null,
        workoutProgramEndDate: endDate || null,
      });
      onRefresh();
      setExpanded(false);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || t('errors.updateStudent'));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm(t('personal.workouts.programResetConfirm'))) return;
    try {
      setResetting(true);
      setError('');
      await api.post(`/students/${student.id}/reset-workout-program`);
      onRefresh();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || t('errors.deleteWorkout'));
    } finally {
      setResetting(false);
    }
  };

  const statusClasses: Record<ReturnType<typeof getWorkoutProgramStatus>, string> = {
    unset: 'bg-dark-50 text-dark-600 border-dark-200',
    upcoming: 'bg-amber-50 text-amber-800 border-amber-200',
    active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    expired: 'bg-red-50 text-red-700 border-red-200',
  };

  return (
    <div className="treinos-student-card__program">
      <button
        type="button"
        onClick={() => setExpanded((open) => !open)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-3 text-left"
      >
        <span className="treinos-student-card__panel-icon" aria-hidden>
          <Calendar className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <span className="treinos-student-card__panel-title mb-0">
            {t('personal.workouts.programPeriodTitle')}
          </span>
          {!expanded && (
            <p className="mt-1 text-[10px] font-medium text-dark-600 tabular-nums">
              {summaryEndBr
                ? t('personal.workouts.programActiveUntilShort', { date: summaryEndBr })
                : t('personal.workouts.programNoEndDate')}
            </p>
          )}
        </div>
        {!expanded && (
          <span
            className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${statusClasses[status]}`}
          >
            {t(`personal.workouts.programStatus.${status}`)}
          </span>
        )}
        {expanded && (
          <span
            className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${statusClasses[status]}`}
          >
            {t(`personal.workouts.programStatus.${status}`)}
          </span>
        )}
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-dark-400 transition-transform duration-200 ${
            expanded ? 'rotate-180' : ''
          }`}
          strokeWidth={2.25}
          aria-hidden
        />
      </button>

      {expanded && (
        <div className="mt-4 pt-4 border-t border-dark-100">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-dark-600 mb-1.5">
            {t('personal.workouts.programStartDate')}
          </label>
          <BrDateInput
            value={startDate}
            onChange={setStartDate}
            placeholder={t('common.datePlaceholder')}
            aria-label={t('personal.workouts.programStartDate')}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-dark-600 mb-1.5">
            {t('personal.workouts.programEndDate')}
          </label>
          <BrDateInput
            value={endDate}
            onChange={setEndDate}
            min={startDate || undefined}
            placeholder={t('common.datePlaceholder')}
            aria-label={t('personal.workouts.programEndDate')}
          />
        </div>
      </div>

      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}

      {status === 'active' && student.workoutProgramEndDate && (
        <p className="text-xs text-dark-500 mt-2">
          {t('personal.workouts.programActiveUntil', {
            date: formatProgramDate(student.workoutProgramEndDate, locale),
          })}
        </p>
      )}

      {status === 'expired' && (
        <p className="mt-3 text-xs font-medium text-red-800">
          {t('personal.workouts.programExpiredMessage')}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-accent-500 px-3 py-2 text-xs font-semibold text-white hover:bg-accent-600 disabled:opacity-60 shadow-soft"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {status === 'expired'
            ? t('personal.workouts.programRenew')
            : t('personal.workouts.programSave')}
        </button>
        {status === 'expired' && (
          <button
            type="button"
            onClick={handleReset}
            disabled={resetting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
          >
            {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {t('personal.workouts.programStartNew')}
          </button>
        )}
      </div>
        </div>
      )}
    </div>
  );
}

function FocusStretchingIcon({ className, strokeWidth = 1.85, ...props }: LucideProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      {...props}
    >
      <path d="M7 4v16" />
      <path d="M17 4v16" />
      <path d="M7 6.5h10" />
      <path d="M7 9.5h10" />
      <path d="M7 12.5h10" />
      <path d="M7 15.5h10" />
      <path d="M6.5 20.5 7 20" />
      <path d="M17.5 20.5 17 20" />
    </svg>
  );
}

const WORKOUT_SECTION_ICONS: Record<ExerciseCategory, ComponentType<LucideProps>> = {
  STRENGTH: Dumbbell,
  STRETCHING: FocusStretchingIcon,
  AEROBIC: HeartPulse,
};

function PersonalWorkoutExercisePreview({
  exercises,
  sectionOrder,
}: {
  exercises: Exercise[];
  sectionOrder?: ExerciseCategory[];
}) {
  const { t } = useTranslation();
  const sortedExercises = useMemo(
    () => sortExercisesBySectionOrder(exercises, sectionOrder),
    [exercises, sectionOrder]
  );
  const sections = useMemo(
    () => {
      const orderedCategories = normalizeSectionOrder(sectionOrder);
      return orderedCategories
        .map((category) => ({
          category,
          title: t(getSectionTitleKey(category, 'personal')),
          exercises: sortedExercises.filter((exercise) => exerciseCategoryOf(exercise) === category),
        }))
        .filter((section) => section.exercises.length > 0);
    },
    [sectionOrder, sortedExercises, t]
  );

  if (sortedExercises.length === 0) return null;

  return (
    <div className="p-4 md:p-5 space-y-6">
      {sections.map((section) => {
        const SectionIcon = WORKOUT_SECTION_ICONS[section.category];
        return (
        <div key={section.category}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h5 className="flex items-center gap-2 text-base font-display font-bold text-dark-900">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent-100 text-accent-600">
                <SectionIcon
                  className="h-3.5 w-3.5"
                  strokeWidth={section.category === 'STRETCHING' ? 1.85 : 2}
                />
              </span>
              {section.title}
            </h5>
            <span className="text-xs font-semibold text-dark-400">
              {t('personal.workouts.exerciseCount', { count: section.exercises.length })}
            </span>
          </div>

          <div className="space-y-3">
            {section.exercises.map((exercise) => {
              const idx = sortedExercises.indexOf(exercise);
              const PlaceholderIcon = WORKOUT_SECTION_ICONS[section.category];
              const imageSrc = exercise.imageUrl
                ? resolveAssetUrl(exercise.imageUrl) || exercise.imageUrl
                : null;

              return (
                <div
                  key={exercise.id ?? `${section.category}-${idx}`}
                  className="rounded-2xl border border-dark-100 bg-white p-3 shadow-soft"
                >
                  <div className="flex gap-3">
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-dark-100 bg-dark-50">
                      {imageSrc ? (
                        <img
                          src={imageSrc}
                          alt={exercise.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-accent-50">
                          <PlaceholderIcon
                            className="h-7 w-7 text-accent-500"
                            strokeWidth={section.category === 'STRETCHING' ? 1.85 : 2}
                          />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h6 className="font-display text-base font-bold leading-snug text-dark-900">
                        {exercise.name}
                      </h6>

                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <div className="min-w-[3.5rem] rounded-xl border border-dark-100 bg-dark-50 px-2.5 py-1.5 text-center">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-dark-400">
                            {t('personal.workouts.setsLabel')}
                          </p>
                          <p className="text-sm font-bold text-dark-900">{exercise.sets}</p>
                        </div>
                        <div className="min-w-[3.5rem] rounded-xl border border-dark-100 bg-dark-50 px-2.5 py-1.5 text-center">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-dark-400">
                            {t('personal.workouts.repsLabel')}
                          </p>
                          <p className="text-sm font-bold text-dark-900">{exercise.reps}</p>
                        </div>
                        {exercise.rest && (
                          <div className="min-w-[3.5rem] rounded-xl border border-dark-100 bg-dark-50 px-2.5 py-1.5 text-center">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-dark-400">
                              {t('personal.workouts.restLabel')}
                            </p>
                            <p className="text-sm font-bold text-dark-900">{exercise.rest}</p>
                          </div>
                        )}
                        {exercise.weight && (
                          <div className="min-w-[3.5rem] rounded-xl border border-dark-100 bg-dark-50 px-2.5 py-1.5 text-center">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-dark-400">
                              {t('personal.workouts.weightLabel')}
                            </p>
                            <p className="text-sm font-bold text-dark-900">{exercise.weight}</p>
                          </div>
                        )}
                      </div>

                      {exercise.notes && (
                        <p className="mt-2 line-clamp-2 text-xs italic text-dark-500">💡 {exercise.notes}</p>
                      )}
                    </div>
                  </div>

                  {exercise.videoUrl && (
                    <div className="mt-3 border-t border-dark-100 pt-3">
                      {getYoutubeVideoId(exercise.videoUrl) ? (
                        <div className="overflow-hidden rounded-xl border border-dark-200 bg-white">
                          <div className="aspect-video">
                            <iframe
                              src={`https://www.youtube.com/embed/${getYoutubeVideoId(exercise.videoUrl)}`}
                              title={t('personal.suggestions.demoTitle', { name: exercise.name })}
                              className="h-full w-full"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                              referrerPolicy="strict-origin-when-cross-origin"
                              allowFullScreen
                            />
                          </div>
                          <a
                            href={exercise.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold text-accent-600 hover:text-accent-700"
                          >
                            {t('personal.suggestions.viewOnYoutube')}
                          </a>
                        </div>
                      ) : (
                        <a
                          href={exercise.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-xl bg-dark-50 px-3 py-2 text-sm font-semibold text-accent-600 hover:bg-dark-100"
                        >
                          {t('personal.suggestions.viewVideoOnYoutube')}
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        );
      })}
    </div>
  );
}

function TreinosPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const daysOfWeek = useWeekdayOptions(true);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<string>('');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [treinosView, setTreinosView] = useState<'student' | 'library'>('student');
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryStudentFilter, setLibraryStudentFilter] = useState('');
  const [expandedExerciseKey, setExpandedExerciseKey] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addModalPreselectedDay, setAddModalPreselectedDay] = useState<string | null>(null);
  const [workoutToEdit, setWorkoutToEdit] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);
  const [workoutToDelete, setWorkoutToDelete] = useState<Workout | null>(null);
  const [deleting, setDeleting] = useState(false);
  const appliedNavStudentRef = useRef<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (students.length === 0) return;

    const stateStudentId = (location.state as { studentId?: string } | null)?.studentId;
    if (
      stateStudentId &&
      stateStudentId !== appliedNavStudentRef.current &&
      students.some((s) => s.id === stateStudentId)
    ) {
      appliedNavStudentRef.current = stateStudentId;
      setSelectedStudent(stateStudentId);
      setTreinosView('student');
      return;
    }

    setSelectedStudent((current) => current || students[0].id);
  }, [students, location.state]);

  useEffect(() => {
    setSelectedDay(null);
  }, [selectedStudent]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [workoutsRes, studentsRes] = await Promise.all([
        api.get('/workouts'),
        api.get('/students')
      ]);
      setWorkouts(workoutsRes.data);
      const studentsData = studentsRes.data;
      setStudents(Array.isArray(studentsData) ? studentsData : (studentsData?.students ?? []));
    } catch (error) {
      console.error('Erro ao carregar dados:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteWorkout = async () => {
    if (!workoutToDelete) return;

    try {
      setDeleting(true);
      await api.delete(`/workouts/${workoutToDelete.id}`);
      setWorkoutToDelete(null);
      loadData();
    } catch (error) {
      console.error('Erro ao deletar treino:', error);
      alert(t('errors.deleteWorkout'));
    } finally {
      setDeleting(false);
    }
  };

  // Filtrar treinos do aluno selecionado
  const studentWorkouts = workouts.filter(w => w.studentId === selectedStudent);
  const selectedStudentData = students.find((s) => s.id === selectedStudent);
  const exerciseCatalogCount = useMemo(() => buildExerciseCatalog(workouts).length, [workouts]);

  const workoutsByDay = daysOfWeek.map((day) => ({
    ...day,
    workout: studentWorkouts.find((w) => w.dayOfWeek === day.value),
  }));
  const todayWeekday = getTodayWeekday();
  const configuredDayCount = workoutsByDay.filter((d) => d.workout).length;

  if (loading) {
    return (
      <div className="w-full flex items-center justify-center py-20">
        <div className="animate-spin w-12 h-12 border-4 border-accent-500 border-t-transparent rounded-full"></div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <PersonalSubpageHeader
        title={t('personal.workouts.title')}
        subtitle={t('personal.workouts.subtitle')}
      />

      {students.length > 0 && (
        <div className="flex gap-2 p-1 bg-dark-100 rounded-xl mb-6">
          <button
            type="button"
            onClick={() => setTreinosView('student')}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-all ${
              treinosView === 'student'
                ? 'bg-white text-dark-900 shadow-soft'
                : 'text-dark-500 hover:text-dark-700'
            }`}
          >
            <Users className="w-4 h-4" />
            {t('personal.workouts.viewByStudent')}
          </button>
          <button
            type="button"
            onClick={() => setTreinosView('library')}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-all ${
              treinosView === 'library'
                ? 'bg-white text-dark-900 shadow-soft'
                : 'text-dark-500 hover:text-dark-700'
            }`}
          >
            <Dumbbell className="w-4 h-4" />
            {t('personal.workouts.viewExerciseLibrary', { count: exerciseCatalogCount })}
          </button>
        </div>
      )}

      {students.length === 0 ? (
        <div className="card-modern p-6 md:p-12 text-center">
          <div className="w-16 h-16 md:w-20 md:h-20 bg-gradient-to-br from-dark-100 to-dark-200 rounded-xl md:rounded-2xl flex items-center justify-center mx-auto mb-4 md:mb-6">
            <Users className="w-8 h-8 md:w-10 md:h-10 text-dark-400" />
          </div>
          <h3 className="text-lg md:text-2xl font-display font-bold text-dark-900 mb-2 md:mb-3">
            {t('personal.workouts.emptyStudentsTitle')}
          </h3>
          <p className="text-dark-500 mb-6 md:mb-8 max-w-md mx-auto text-sm md:text-lg">
            {t('personal.workouts.emptyStudentsDesc')}
          </p>
        </div>
      ) : treinosView === 'library' ? (
        <ExerciseLibraryPanel
          workouts={workouts}
          students={students}
          expandedKey={expandedExerciseKey}
          onToggleExpand={(key) => setExpandedExerciseKey((prev) => (prev === key ? null : key))}
          search={librarySearch}
          onSearchChange={setLibrarySearch}
          studentFilter={libraryStudentFilter}
          onStudentFilterChange={setLibraryStudentFilter}
        />
      ) : (
        <>
          {/* Seletor de Aluno */}
          <div className="card-modern treinos-student-card mb-6">
            <div className="treinos-student-card__hero">
              <div
                className="treinos-student-card__avatar"
                aria-hidden
              >
                {selectedStudentData?.name?.charAt(0).toUpperCase() ?? '?'}
              </div>
              <div className="treinos-student-card__hero-body">
                <span className="treinos-student-card__eyebrow">
                  {t('personal.workouts.selectStudent')}
                </span>
                <CustomSelect
                  value={selectedStudent}
                  onChange={setSelectedStudent}
                  options={students.map((s) => ({
                    value: s.id,
                    label: s.workoutProgramAdjustmentPending
                      ? `${s.name} · ${t('personal.workouts.programAdjustmentPendingShort')}`
                      : s.name,
                  }))}
                  placeholder={t('personal.workouts.selectStudent')}
                  aria-label={t('personal.workouts.selectStudent')}
                />
              </div>
            </div>

            {selectedStudentData && (
              <div className="treinos-student-card__context">
                {selectedStudentData.trainingDays && selectedStudentData.trainingDays.length > 0 && (
                  <div className="treinos-student-card__panel">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <span className="treinos-student-card__panel-icon" aria-hidden>
                        <CalendarDays className="h-3.5 w-3.5" />
                      </span>
                      <h4 className="treinos-student-card__panel-title mb-0 shrink-0">
                        {t('personal.workouts.studentTrainingDaysLabel')}
                      </h4>
                      <StudentTrainingDaysBadges
                        trainingDays={selectedStudentData.trainingDays}
                        tone="accent"
                        className="mt-0 min-w-0"
                      />
                    </div>
                  </div>
                )}

                <div
                  className={`treinos-student-card__panel ${
                    !selectedStudentData.trainingDays?.length ? 'md:col-span-2' : ''
                  }`}
                >
                  <StudentWorkoutProgramPanel student={selectedStudentData} onRefresh={loadData} />
                </div>
              </div>
            )}
          </div>

          {selectedStudentData?.workoutProgramAdjustmentPending && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="text-sm font-semibold text-amber-900">
                {t('personal.workouts.programAdjustmentPendingTitle')}
              </p>
              <p className="text-xs text-amber-800 mt-1">
                {t('personal.workouts.programAdjustmentPendingDesc')}
              </p>
            </div>
          )}

          <div className="card-modern p-4 md:p-6 mb-6">
            <div className="workout-week-list__head">
              <div>
                <h3 className="text-lg font-display font-bold text-dark-900">
                  {t('personal.workouts.selectWeekday')}
                </h3>
              </div>
              <div
                className="workout-week-list__meter"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={workoutsByDay.length}
                aria-valuenow={configuredDayCount}
                aria-label={t('personal.workouts.weekdayProgress', {
                  configured: configuredDayCount,
                  total: workoutsByDay.length,
                })}
              >
                <div className="workout-week-list__meter-track">
                  <div
                    className="workout-week-list__meter-fill"
                    style={{ width: `${Math.round((configuredDayCount / workoutsByDay.length) * 100)}%` }}
                  />
                </div>
                <span className="workout-week-list__meter-label">
                  {t('personal.workouts.weekdayProgress', {
                    configured: configuredDayCount,
                    total: workoutsByDay.length,
                  })}
                </span>
              </div>
            </div>

            <ul
              className="workout-week-list"
              role="listbox"
              aria-label={t('personal.workouts.selectWeekday')}
            >
              {workoutsByDay.map((day) => {
                const isSelected = selectedDay === day.value;
                const hasWorkout = Boolean(day.workout);
                const isToday = day.value === todayWeekday;

                return (
                  <li key={day.value} className="workout-week-list__item">
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      aria-label={`${day.label}${hasWorkout ? `: ${day.workout!.name}` : `: ${t('personal.workouts.dayNoWorkoutShort')}`}`}
                      onClick={() => setSelectedDay(day.value)}
                      className={[
                        'workout-week-list__cell',
                        hasWorkout ? 'workout-week-list__cell--configured' : 'workout-week-list__cell--empty',
                        isSelected ? 'workout-week-list__cell--selected' : '',
                        isToday ? 'workout-week-list__cell--today' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {isToday && (
                        <span className="workout-week-list__today">{t('personal.workouts.todayBadge')}</span>
                      )}
                      <span className="workout-week-list__tile">{day.short}</span>
                      <span className="workout-week-list__meta">
                        {hasWorkout
                          ? day.workout!.name
                          : t('personal.workouts.dayNoWorkoutShort')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Card do Dia Selecionado */}
          {selectedDay && (() => {
            const dayData = workoutsByDay.find(d => d.value === selectedDay);
            if (!dayData) return null;

            return (
              <div className="card-modern overflow-hidden p-0 animate-scaleIn shadow-medium">
                <div className="workout-hero-animated relative overflow-hidden px-4 pt-4 pb-5 md:px-6 md:pt-5 md:pb-6 text-white">
                  <div className="workout-hero-animated__bg" aria-hidden />
                  <div className="workout-hero-animated__blob workout-hero-animated__blob--a" aria-hidden />
                  <div className="workout-hero-animated__blob workout-hero-animated__blob--b" aria-hidden />
                  <div className="workout-hero-animated__blob workout-hero-animated__blob--c" aria-hidden />

                  <div className="workout-hero-animated__content">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-accent-800 shadow-soft">
                        <Calendar className="h-3.5 w-3.5 text-accent-600" />
                        {dayData.label}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold text-white/90 ring-1 ring-white/20">
                        {dayData.workout ? t('common.workoutConfigured') : t('common.noWorkoutDefined')}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {dayData.workout && (
                        <button
                          type="button"
                          onClick={() => setWorkoutToEdit(dayData.workout!)}
                          className="shrink-0 rounded-xl bg-white/15 p-2 text-white/90 ring-1 ring-white/20 transition-colors hover:bg-white/25"
                          title={t('common.edit')}
                          aria-label={t('common.edit')}
                        >
                          <Edit2 className="h-5 w-5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedDay(null)}
                        className="shrink-0 rounded-xl bg-white/15 p-2 text-white/90 ring-1 ring-white/20 transition-colors hover:bg-white/25"
                        aria-label={t('common.close')}
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                  </div>

                  {dayData.workout ? (
                    <>
                      <h3 className="relative text-2xl font-display font-bold leading-tight">
                        {dayData.workout.name}
                      </h3>
                      {dayData.workout.description && (
                        <p className="relative mt-1.5 text-sm leading-relaxed text-white/80 line-clamp-2">
                          {dayData.workout.description}
                        </p>
                      )}

                      <div className="relative mt-4 flex items-center gap-3 rounded-2xl bg-white/90 px-3 py-2.5 text-accent-900 shadow-soft">
                        <div className="flex items-center gap-2 min-w-0">
                          <Dumbbell className="h-4 w-4 shrink-0 text-accent-600" />
                          <span className="text-sm font-semibold truncate">
                            {t('personal.workouts.exerciseCount', {
                              count: countExercisesForCategory(
                                dayData.workout.exercises || [],
                                'STRENGTH'
                              ),
                            })}
                          </span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="relative py-2">
                      <p className="text-lg font-display font-bold">{dayData.label}</p>
                      <p className="mt-1 text-sm text-white/80">
                        {t('personal.workouts.noWorkoutForDayDesc', { day: dayData.label })}
                      </p>
                    </div>
                  )}
                  </div>
                </div>

                {dayData.workout ? (
                  dayData.workout.exercises && dayData.workout.exercises.length > 0 ? (
                    <PersonalWorkoutExercisePreview
                      exercises={dayData.workout.exercises}
                      sectionOrder={dayData.workout.sectionOrder}
                    />
                  ) : null
                ) : (
                  <div className="px-4 py-8 md:px-6 md:py-10 text-center">
                    <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-dark-50">
                      <Dumbbell className="h-8 w-8 text-dark-400" />
                    </div>
                    <h4 className="text-lg font-display font-bold text-dark-900 mb-2">
                      {t('personal.workouts.noWorkoutForDayTitle')}
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setAddModalPreselectedDay(dayData.value);
                        setShowAddModal(true);
                      }}
                      className="btn-primary mt-4 inline-flex items-center gap-2"
                    >
                      <Plus className="h-5 w-5" />
                      {t('personal.workouts.createWorkoutForDay', { day: dayData.label })}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
        </>
      )}

      {showAddModal && (
        <AddWorkoutModal
          students={students}
          workouts={workouts}
          preSelectedStudentId={selectedStudent}
          preSelectedDayOfWeek={addModalPreselectedDay ?? undefined}
          onClose={() => {
            setShowAddModal(false);
            setAddModalPreselectedDay(null);
          }}
          onSuccess={() => {
            setShowAddModal(false);
            setAddModalPreselectedDay(null);
            loadData();
          }}
        />
      )}

      {workoutToEdit && (
        <EditWorkoutModal
          workout={workoutToEdit}
          students={students}
          onClose={() => setWorkoutToEdit(null)}
          onSuccess={() => {
            setWorkoutToEdit(null);
            loadData();
          }}
        />
      )}

      {workoutToDelete && (
        <DeleteWorkoutModal
          workout={workoutToDelete}
          onClose={() => setWorkoutToDelete(null)}
          onConfirm={handleDeleteWorkout}
          deleting={deleting}
        />
      )}
    </div>
  );
}

function formatCpfDisplay(value: string | undefined): string {
  if (!value) return '';
  const d = value.replace(/\D/g, '');
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

function formatCepDisplay(value: string | undefined): string {
  if (!value) return '';
  const d = value.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

function PerfilPage() {
  const { t } = useTranslation();
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();
  const [showPlans, setShowPlans] = useState(false);
  const [showPersonalization, setShowPersonalization] = useState(false);
  const [editing, setEditing] = useState(false);
  const isPro = (user?.maxStudentsAllowed ?? 2) > 2;
  const supportWhatsappNumber = (import.meta.env.VITE_SUPPORT_WHATSAPP_NUMBER || '5585992654339').replace(/\D/g, '');
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [form, setForm] = useState({
    name: user?.name ?? '',
    phone: user?.phone ?? '',
    taxId: user?.taxId ? formatCpfDisplay(user.taxId) : '',
    address: user?.address ?? '',
    addressNumber: user?.addressNumber ?? '',
    complement: user?.complement ?? '',
    province: user?.province ?? '',
    postalCode: user?.postalCode ? formatCepDisplay(user.postalCode) : '',
  });
  useEffect(() => {
    setForm({
      name: user?.name ?? '',
      phone: user?.phone ?? '',
      taxId: user?.taxId ? formatCpfDisplay(user.taxId) : '',
      address: user?.address ?? '',
      addressNumber: user?.addressNumber ?? '',
      complement: user?.complement ?? '',
      province: user?.province ?? '',
      postalCode: user?.postalCode ? formatCepDisplay(user.postalCode) : '',
    });
  }, [user?.name, user?.phone, user?.taxId, user?.address, user?.addressNumber, user?.complement, user?.province, user?.postalCode]);

  const handleSaveProfile = async () => {
    setProfileError('');
    setSaving(true);
    try {
      const res = await api.patch('/personal/me', {
        name: form.name.trim() || undefined,
        phone: form.phone.trim() || null,
        taxId: form.taxId.replace(/\D/g, '') || null,
        address: form.address.trim() || null,
        addressNumber: form.addressNumber.trim() || null,
        complement: form.complement.trim() || null,
        province: form.province.trim() || null,
        postalCode: form.postalCode.replace(/\D/g, '') || null,
      });
      updateUser(res.data);
      setEditing(false);
    } catch (err: any) {
      setProfileError(err.response?.data?.error || t('errors.saveProfile'));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleOpenSupport = () => {
    if (!supportWhatsappNumber) return;
    const message = `${t('personal.workouts.supportMessage')}${user?.name ? `\n\n${t('personal.profile.supportName', { name: user.name })}` : ''}`;
    const whatsappUrl = `https://wa.me/${supportWhatsappNumber}?text=${encodeURIComponent(message)}`;
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="w-full">
      <PersonalSubpageHeader
        title={t('personal.profileTitle')}
        subtitle={t('personal.profileSubtitle')}
      />

      {/* Área Assinatura - clicável para expandir planos */}
      <div className="card-modern p-6 md:p-8 mb-6">
        <button
          type="button"
          onClick={() => setShowPlans((v) => !v)}
          className="w-full flex items-center justify-between gap-4 text-left hover:opacity-90 transition-opacity"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-gradient-to-br from-accent-100 to-accent-200 rounded-xl flex items-center justify-center">
              <Dumbbell className="w-6 h-6 text-accent-600" />
            </div>
            <div>
              <h4 className="text-lg font-display font-bold text-dark-900">{t('personal.subscriptionSection')}</h4>
              <p className="text-dark-500 text-sm">{t('personal.subscriptionSectionDesc')}</p>
            </div>
          </div>
          <span className={`text-2xl text-dark-400 transition-transform ${showPlans ? 'rotate-180' : ''}`}>▼</span>
        </button>

        {showPlans && (
          <div className="mt-6 pt-6 border-t border-dark-100">
            <div className="grid grid-cols-1 gap-4">
              {!isPro && (
                <div className="rounded-xl border-2 border-dark-200 bg-dark-50/50 p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h5 className="font-display font-bold text-dark-900">
                      {t('subscription.freePlan')}
                    </h5>
                    <span className="text-lg font-display font-bold text-dark-900">
                      {t('subscription.freePrice')}
                    </span>
                  </div>
                  <ul className="space-y-2 text-sm text-dark-600">
                    <li className="flex items-center gap-2">
                      <span className="text-emerald-500">✓</span>
                      {t('subscription.studentsLimit', { count: user?.maxStudentsAllowed ?? 2 })}
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="text-emerald-500">✓</span> {t('personal.benefitWorkouts')}
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="text-emerald-500">✓</span> {t('personal.benefitEvolution')}
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="text-emerald-500">✓</span> {t('personal.benefitMessages')}
                    </li>
                  </ul>
                </div>
              )}
              <SubscriptionPanel
                isPro={isPro}
                onProActivated={() => updateUser({ maxStudentsAllowed: 999 })}
              />
            </div>
          </div>
        )}
      </div>

      <div className="card-modern p-6 md:p-8 mb-6">
        <button
          type="button"
          onClick={() => setShowPersonalization((v) => !v)}
          className="w-full flex items-center justify-between gap-4 text-left hover:opacity-90 transition-opacity"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-gradient-to-br from-accent-100 to-accent-200 rounded-xl flex items-center justify-center">
              <Palette className="w-6 h-6 text-accent-600" />
            </div>
            <div>
              <h4 className="text-lg font-display font-bold text-dark-900">{t('personal.personalizationSection')}</h4>
              <p className="text-dark-500 text-sm">{t('personal.personalizationSectionDesc')}</p>
            </div>
          </div>
          <span className={`text-2xl text-dark-400 transition-transform ${showPersonalization ? 'rotate-180' : ''}`}>▼</span>
        </button>

        {showPersonalization && (
          <div className="mt-6 pt-6 border-t border-dark-100 space-y-6">
            <PersonalLogoUpload user={user} onUpdated={updateUser} />
            <PersonalBrandSettings user={user} onUpdated={updateUser} />
          </div>
        )}
      </div>

      <div className="card-modern p-5 md:p-6 mb-6">
        <div className="relative flex items-center gap-4 mb-6">
          <div className="relative">
            {resolveAssetUrl(user?.logoUrl) ? (
              <div className="w-14 h-14 md:w-16 md:h-16 rounded-full border border-dark-100 bg-white flex items-center justify-center overflow-hidden shadow-medium">
                <img
                  src={resolveAssetUrl(user?.logoUrl)!}
                  alt=""
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-14 h-14 md:w-16 md:h-16 bg-gradient-accent rounded-full flex items-center justify-center text-white font-bold text-2xl md:text-3xl shadow-medium">
                {user?.name?.charAt(0)}
              </div>
            )}
            {isPro && (
              <span className="absolute -top-2.5 -right-0.5 flex items-center justify-center w-6 h-6 md:w-7 md:h-7 rounded-full bg-amber-400 text-amber-900 shadow-medium ring-2 ring-white" title={t('personal.profile.proPlanTitle')}>
                <Crown className="w-3 h-3 md:w-4 md:h-4" />
              </span>
            )}
          </div>
          {isPro && (
            <span className="absolute -top-3 right-0 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
              {t('personal.profile.proBadge')}
            </span>
          )}
          <div>
            <h3 className="text-lg font-display font-bold text-dark-900 mb-0.5 pr-12">
              {user?.name}
            </h3>
            <p className="text-dark-500 text-sm">{user?.email}</p>
          </div>
        </div>

        <div className="profile-account">
          <div className="profile-account__header">
            <div>
              <h4 className="text-base font-display font-bold text-dark-900">
                {t('personal.accountInfo')}
              </h4>
            </div>
            {!editing && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-accent-200 bg-accent-50 px-3 py-2 text-xs font-semibold text-accent-700 transition-colors hover:bg-accent-100 md:text-sm"
              >
                <Edit2 className="h-3.5 w-3.5" />
                {t('personal.profile.editShort')}
              </button>
            )}
          </div>

          {profileError && (
            <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {profileError}
            </p>
          )}

          {editing ? (
            <div className="space-y-4">
              <section className="profile-account__section" aria-labelledby="profile-section-identity">
                <h5 id="profile-section-identity" className="profile-account__section-title">
                  <span className="profile-account__section-icon" aria-hidden>
                    <UserIcon className="h-3.5 w-3.5" />
                  </span>
                  {t('personal.profile.sectionIdentity')}
                </h5>
                <div className="profile-account__field-grid">
                  <div className="profile-account__field--full">
                    <label className="profile-account__label" htmlFor="profile-name">{t('personal.profile.name')}</label>
                    <input
                      id="profile-name"
                      type="text"
                      autoComplete="name"
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      className="input-modern"
                    />
                  </div>
                  <div className="profile-account__field--full">
                    <label className="profile-account__label">{t('personal.profile.email')}</label>
                    <div className="profile-account__readonly" aria-readonly="true">
                      <Mail className="h-4 w-4 shrink-0 text-dark-400" aria-hidden />
                      <span className="min-w-0 truncate">{user?.email}</span>
                      <span className="profile-account__readonly-badge">
                        <Lock className="h-3 w-3" aria-hidden />
                        {t('personal.profile.lockedField')}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-dark-400">{t('personal.profile.emailReadonly')}</p>
                  </div>
                </div>
              </section>

              <section className="profile-account__section" aria-labelledby="profile-section-contact">
                <h5 id="profile-section-contact" className="profile-account__section-title">
                  <span className="profile-account__section-icon" aria-hidden>
                    <Phone className="h-3.5 w-3.5" />
                  </span>
                  {t('personal.profile.sectionContact')}
                </h5>
                <div className="profile-account__field-grid">
                  <div>
                    <label className="profile-account__label" htmlFor="profile-phone">{t('personal.profile.phone')}</label>
                    <input
                      id="profile-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                      placeholder={t('personal.profile.phonePlaceholder')}
                      className="input-modern"
                    />
                  </div>
                  <div>
                    <label className="profile-account__label" htmlFor="profile-tax-id">{t('personal.profile.taxId')}</label>
                    <input
                      id="profile-tax-id"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={form.taxId}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '').slice(0, 11);
                        setForm((f) => ({ ...f, taxId: formatCpfDisplay(v) }));
                      }}
                      placeholder={t('personal.profile.taxIdPlaceholder')}
                      className="input-modern"
                    />
                  </div>
                </div>
              </section>

              <section className="profile-account__section" aria-labelledby="profile-section-address">
                <h5 id="profile-section-address" className="profile-account__section-title">
                  <span className="profile-account__section-icon" aria-hidden>
                    <MapPin className="h-3.5 w-3.5" />
                  </span>
                  {t('personal.profile.sectionAddress')}
                </h5>
                <div className="profile-account__field-grid">
                  <div className="profile-account__field--full">
                    <label className="profile-account__label" htmlFor="profile-cep">{t('personal.profile.cep')}</label>
                    <input
                      id="profile-cep"
                      type="text"
                      inputMode="numeric"
                      autoComplete="postal-code"
                      value={form.postalCode}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '').slice(0, 8);
                        setForm((f) => ({ ...f, postalCode: formatCepDisplay(v) }));
                      }}
                      placeholder={t('personal.profile.cepPlaceholder')}
                      className="input-modern"
                    />
                  </div>
                  <div className="sm:col-span-2 md:col-span-1">
                    <label className="profile-account__label" htmlFor="profile-street">{t('personal.profile.street')}</label>
                    <input
                      id="profile-street"
                      type="text"
                      autoComplete="street-address"
                      value={form.address}
                      onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                      placeholder={t('personal.profile.streetPlaceholder')}
                      className="input-modern"
                    />
                  </div>
                  <div>
                    <label className="profile-account__label" htmlFor="profile-number">{t('personal.profile.number')}</label>
                    <input
                      id="profile-number"
                      type="text"
                      autoComplete="off"
                      value={form.addressNumber}
                      onChange={(e) => setForm((f) => ({ ...f, addressNumber: e.target.value }))}
                      placeholder={t('personal.profile.numberPlaceholder')}
                      className="input-modern"
                    />
                  </div>
                  <div>
                    <label className="profile-account__label" htmlFor="profile-complement">{t('personal.profile.complement')}</label>
                    <input
                      id="profile-complement"
                      type="text"
                      autoComplete="off"
                      value={form.complement}
                      onChange={(e) => setForm((f) => ({ ...f, complement: e.target.value }))}
                      placeholder={t('personal.profile.complementPlaceholder')}
                      className="input-modern"
                    />
                  </div>
                  <div className="profile-account__field--full sm:col-span-2">
                    <label className="profile-account__label" htmlFor="profile-district">{t('personal.profile.district')}</label>
                    <input
                      id="profile-district"
                      type="text"
                      autoComplete="address-level2"
                      value={form.province}
                      onChange={(e) => setForm((f) => ({ ...f, province: e.target.value }))}
                      placeholder={t('personal.profile.districtPlaceholder')}
                      className="input-modern"
                    />
                  </div>
                </div>
              </section>

              <div className="profile-account__actions">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setForm({
                      name: user?.name ?? '',
                      phone: user?.phone ?? '',
                      taxId: user?.taxId ? formatCpfDisplay(user.taxId) : '',
                      address: user?.address ?? '',
                      addressNumber: user?.addressNumber ?? '',
                      complement: user?.complement ?? '',
                      province: user?.province ?? '',
                      postalCode: user?.postalCode ? formatCepDisplay(user.postalCode) : '',
                    });
                  }}
                  className="w-full rounded-xl border border-dark-200 px-4 py-3 text-sm font-semibold text-dark-700 transition-colors hover:bg-dark-50 sm:w-auto sm:py-2.5"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={saving}
                  className="w-full rounded-xl bg-accent-500 px-4 py-3 text-sm font-semibold text-white shadow-medium transition-colors hover:bg-accent-600 disabled:opacity-70 sm:w-auto sm:py-2.5"
                >
                  {saving ? t('common.saving') : t('common.save')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="profile-account__summary-group">
                <p className="text-[11px] font-bold uppercase tracking-wide text-dark-400">{t('personal.profile.sectionIdentity')}</p>
                <div className="profile-account__summary-row">
                  <span className="profile-account__summary-icon" aria-hidden><UserIcon className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="profile-account__summary-label">{t('personal.profile.name')}</p>
                    <p className="profile-account__summary-value">{user?.name}</p>
                  </div>
                </div>
                <div className="profile-account__summary-row">
                  <span className="profile-account__summary-icon" aria-hidden><Mail className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="profile-account__summary-label">{t('personal.profile.email')}</p>
                    <p className="profile-account__summary-value">{user?.email}</p>
                  </div>
                </div>
              </div>

              <div className="profile-account__summary-group">
                <p className="text-[11px] font-bold uppercase tracking-wide text-dark-400">{t('personal.profile.sectionContact')}</p>
                <div className="profile-account__summary-row">
                  <span className="profile-account__summary-icon" aria-hidden><Phone className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="profile-account__summary-label">{t('personal.profile.phone')}</p>
                    <p className={user?.phone ? 'profile-account__summary-value' : 'profile-account__summary-empty'}>
                      {user?.phone || t('personal.profile.notProvided')}
                    </p>
                  </div>
                </div>
                <div className="profile-account__summary-row">
                  <span className="profile-account__summary-icon" aria-hidden><CreditCard className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="profile-account__summary-label">{t('personal.profile.taxIdLabel')}</p>
                    <p className={user?.taxId ? 'profile-account__summary-value' : 'profile-account__summary-empty'}>
                      {user?.taxId ? formatCpfDisplay(user.taxId) : t('personal.profile.notProvided')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="profile-account__summary-group">
                <p className="text-[11px] font-bold uppercase tracking-wide text-dark-400">{t('personal.profile.sectionAddress')}</p>
                <div className="profile-account__summary-row">
                  <span className="profile-account__summary-icon" aria-hidden><MapPin className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="profile-account__summary-label">{t('personal.profile.address')}</p>
                    {(user?.address || user?.postalCode) ? (
                      <p className="profile-account__summary-value">
                        {[user.address, user.addressNumber && `nº ${user.addressNumber}`, user.complement, user.province].filter(Boolean).join(', ')}
                        {user.postalCode && (
                          <>
                            <br />
                            <span className="text-dark-500 font-medium">
                              {t('personal.profile.postalCodeInline', { code: formatCepDisplay(user.postalCode) })}
                            </span>
                          </>
                        )}
                      </p>
                    ) : (
                      <p className="profile-account__summary-empty">{t('personal.profile.notProvided')}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

          <div className="pt-5 border-t">
            <div className="flex flex-col md:flex-row gap-2 md:items-center">
              <button
                onClick={handleLogout}
                className="w-full md:w-auto px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-semibold text-sm rounded-xl transition-colors inline-flex items-center justify-center gap-2 shadow-medium"
              >
                <LogOut className="w-4 h-4" />
                {t('personal.profile.logoutAccount')}
              </button>
            </div>
          </div>
      </div>

      <div className="mb-6">
        {isPro && supportWhatsappNumber && (
          <button
            type="button"
            onClick={handleOpenSupport}
            className="mb-5 w-full px-4 py-2.5 border border-emerald-300 text-emerald-700 hover:bg-emerald-50 font-semibold text-sm rounded-xl transition-colors inline-flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            {t('personal.profile.contactSupport')}
          </button>
        )}
        <AccountDeletionSection userType="personal" onDelete={() => setShowDeleteAccount(true)} />
      </div>

      {showDeleteAccount && (
        <DeleteAccountModal
          userType="personal"
          userEmail={user?.email}
          onClose={() => setShowDeleteAccount(false)}
          onDeleted={() => {
            setShowDeleteAccount(false);
            logout();
            navigate('/login');
          }}
        />
      )}
    </div>
  );
}

function DeleteWorkoutModal({ 
  workout, 
  onClose, 
  onConfirm, 
  deleting 
}: { 
  workout: Workout; 
  onClose: () => void; 
  onConfirm: () => void; 
  deleting: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-strong max-w-md w-full p-8 animate-scaleIn">
        <div className="text-center">
          <div className="w-20 h-20 bg-red-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <AlertTriangle className="w-10 h-10 text-red-600" />
          </div>
          <h3 className="text-2xl font-display font-bold text-dark-900 mb-2">
            {t('personal.workouts.deleteTitle')}
          </h3>
          <p className="text-dark-500 mb-2">
            {t('personal.workouts.deleteConfirm', { name: workout.name })}
          </p>
          <p className="text-sm text-dark-400 mb-6">
            {t('personal.workouts.deleteWarning')}
          </p>
          
          <div className="flex gap-3">
            <button
              onClick={onClose}
              disabled={deleting}
              className="flex-1 px-6 py-3 border-2 border-dark-200 text-dark-700 font-semibold rounded-xl hover:bg-dark-50 transition-colors disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={onConfirm}
              disabled={deleting}
              className="flex-1 px-6 py-3 bg-red-600 text-white font-semibold rounded-xl hover:bg-red-700 transition-colors disabled:opacity-50"
            >
              {deleting ? t('common.deleting') : t('common.delete')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function WorkoutExerciseCategorySection({
  title,
  addLabel,
  emptyTitle,
  emptyHint,
  entries,
  expandedExerciseIndex,
  exerciseToDeleteIndex,
  showSaveToLibrary,
  headerActions,
  sectionDragHandle,
  onAdd,
  onExpand,
  onCollapse,
  onConfirmDelete,
  onCancelDelete,
  onDelete,
  onSaveToLibrary,
  onUpdate,
  onReorder,
}: {
  title: string;
  addLabel: string;
  emptyTitle: string;
  emptyHint: string;
  entries: { exercise: Exercise; index: number }[];
  expandedExerciseIndex: number | null;
  exerciseToDeleteIndex: number | null;
  showSaveToLibrary?: boolean;
  headerActions?: ReactNode;
  sectionDragHandle?: ReactNode;
  onAdd: () => void;
  onExpand: (index: number) => void;
  onCollapse: () => void;
  onConfirmDelete: (index: number) => void;
  onCancelDelete: () => void;
  onDelete: (index: number) => void;
  onSaveToLibrary?: (index: number) => void;
  onUpdate: (index: number, field: keyof Exercise, value: Exercise[keyof Exercise]) => void;
  onReorder?: (fromPosition: number, toPosition: number) => void;
}) {
  const { t } = useTranslation();
  const [draggingPos, setDraggingPos] = useState<number | null>(null);
  const [dragOverPos, setDragOverPos] = useState<number | null>(null);
  const canReorder = Boolean(onReorder) && entries.length > 1;

  const resetDrag = () => {
    setDraggingPos(null);
    setDragOverPos(null);
  };

  const handleDrop = (position: number) => {
    if (draggingPos === null || draggingPos === position || !onReorder) return;
    onReorder(draggingPos, position);
    resetDrag();
  };

  return (
    <div>
      <div className="mb-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="min-w-0 text-lg font-display font-bold text-dark-900">
            {title} ({entries.length})
          </h4>
          {sectionDragHandle}
        </div>
        <div className="flex flex-wrap gap-2">
          {headerActions}
          <button type="button" onClick={onAdd} className="btn-primary text-sm inline-flex items-center gap-2">
            <Plus className="w-4 h-4" />
            {addLabel}
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="bg-dark-50 border-2 border-dashed border-dark-200 rounded-xl p-8 text-center">
          <Dumbbell className="w-12 h-12 text-dark-300 mx-auto mb-3" />
          <p className="text-dark-500">{emptyTitle}</p>
          <p className="text-sm text-dark-400 mt-1">{emptyHint}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {canReorder && (
            <p className="text-xs text-dark-400">{t('personal.workouts.dragToReorderHint')}</p>
          )}
          {entries.map(({ exercise, index }, position) => (
            <WorkoutExerciseEditorCard
              key={`${index}-${exercise.name}-${position}`}
              exercise={exercise}
              index={index}
              isExpanded={expandedExerciseIndex === index}
              isConfirmingDelete={exerciseToDeleteIndex === index}
              isDragging={draggingPos === position}
              isDragOver={dragOverPos === position && draggingPos !== position}
              showDragHandle={canReorder && expandedExerciseIndex !== index}
              showSaveToLibrary={showSaveToLibrary}
              onDragHandleStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', String(position));
                setDraggingPos(position);
              }}
              onDragHandleEnd={resetDrag}
              onDragOver={(event) => {
                if (draggingPos === null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDragOverPos(position);
              }}
              onDragLeave={() => {
                if (dragOverPos === position) setDragOverPos(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                handleDrop(position);
              }}
              onExpand={() => onExpand(index)}
              onCollapse={onCollapse}
              onConfirmDelete={() => onConfirmDelete(index)}
              onCancelDelete={onCancelDelete}
              onDelete={() => onDelete(index)}
              onSaveToLibrary={onSaveToLibrary ? () => onSaveToLibrary(index) : undefined}
              onUpdate={(field, value) => onUpdate(index, field, value)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function WorkoutExerciseSectionsBlock({
  sectionOrder,
  onSectionOrderChange,
  exercises,
  expandedExerciseIndex,
  exerciseToDeleteIndex,
  onAdd,
  onExpand,
  onCollapse,
  onConfirmDelete,
  onCancelDelete,
  onDelete,
  onUpdate,
  onReorderExercise,
  strengthHeaderActions,
}: {
  sectionOrder: ExerciseCategory[];
  onSectionOrderChange: (order: ExerciseCategory[]) => void;
  exercises: Exercise[];
  expandedExerciseIndex: number | null;
  exerciseToDeleteIndex: number | null;
  onAdd: (category: ExerciseCategory) => void;
  onExpand: (index: number) => void;
  onCollapse: () => void;
  onConfirmDelete: (index: number) => void;
  onCancelDelete: () => void;
  onDelete: (index: number) => void;
  onUpdate: (index: number, field: keyof Exercise, value: Exercise[keyof Exercise]) => void;
  onReorderExercise: (category: ExerciseCategory, fromPos: number, toPos: number) => void;
  strengthHeaderActions?: ReactNode;
}) {
  const { t } = useTranslation();
  const [draggingSectionPos, setDraggingSectionPos] = useState<number | null>(null);
  const [dragOverSectionPos, setDragOverSectionPos] = useState<number | null>(null);
  const canReorderSections = sectionOrder.length > 1;

  const resetSectionDrag = () => {
    setDraggingSectionPos(null);
    setDragOverSectionPos(null);
  };

  const sectionProps = (category: ExerciseCategory) => {
    if (category === 'STRETCHING') {
      return {
        title: t('personal.workouts.stretchingTitle'),
        addLabel: t('personal.workouts.addStretching'),
        emptyTitle: t('personal.workouts.noStretchingAdded'),
        emptyHint: t('personal.workouts.noStretchingHint'),
      };
    }
    if (category === 'AEROBIC') {
      return {
        title: t('personal.workouts.aerobicTitle'),
        addLabel: t('personal.workouts.addAerobic'),
        emptyTitle: t('personal.workouts.noAerobicAdded'),
        emptyHint: t('personal.workouts.noAerobicHint'),
      };
    }
    return {
      title: t('personal.workouts.exercisesTitle'),
      addLabel: t('personal.workouts.addExercise'),
      emptyTitle: t('personal.workouts.noExercisesAdded'),
      emptyHint: t('personal.workouts.noExercisesHint'),
    };
  };

  return (
    <div className="space-y-8">
      {sectionOrder.map((category, position) => {
        const props = sectionProps(category);
        return (
          <div
            key={category}
            className={`rounded-2xl transition-colors ${
              dragOverSectionPos === position && draggingSectionPos !== position
                ? 'bg-accent-50/50 ring-2 ring-accent-200'
                : ''
            } ${draggingSectionPos === position ? 'opacity-60' : ''}`}
            onDragOver={(event) => {
              if (draggingSectionPos === null) return;
              event.preventDefault();
              setDragOverSectionPos(position);
            }}
            onDragLeave={() => {
              if (dragOverSectionPos === position) setDragOverSectionPos(null);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (draggingSectionPos !== null && draggingSectionPos !== position) {
                onSectionOrderChange(reorderSectionOrder(sectionOrder, draggingSectionPos, position));
              }
              resetSectionDrag();
            }}
          >
            <WorkoutExerciseCategorySection
              title={props.title}
              addLabel={props.addLabel}
              emptyTitle={props.emptyTitle}
              emptyHint={props.emptyHint}
              entries={exercisesForCategory(exercises, category)}
              expandedExerciseIndex={expandedExerciseIndex}
              exerciseToDeleteIndex={exerciseToDeleteIndex}
              headerActions={category === 'STRENGTH' ? strengthHeaderActions : undefined}
              sectionDragHandle={
                canReorderSections ? (
                  <button
                    type="button"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', category);
                      setDraggingSectionPos(position);
                    }}
                    onDragEnd={resetSectionDrag}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-xs font-medium text-dark-500 hover:bg-dark-100 cursor-grab active:cursor-grabbing touch-none"
                    aria-label={t('personal.workouts.dragSection')}
                    title={t('personal.workouts.dragSection')}
                  >
                    <GripVertical className="w-4 h-4" />
                    {t('personal.workouts.dragSection')}
                  </button>
                ) : undefined
              }
              onAdd={() => onAdd(category)}
              onExpand={onExpand}
              onCollapse={onCollapse}
              onConfirmDelete={onConfirmDelete}
              onCancelDelete={onCancelDelete}
              onDelete={onDelete}
              onUpdate={onUpdate}
              onReorder={(fromPos, toPos) => onReorderExercise(category, fromPos, toPos)}
            />
          </div>
        );
      })}
    </div>
  );
}

function WorkoutExerciseEditorCard({
  exercise,
  index,
  isExpanded,
  isConfirmingDelete,
  showSaveToLibrary = false,
  showDragHandle = false,
  isDragging = false,
  isDragOver = false,
  onDragHandleStart,
  onDragHandleEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  onExpand,
  onCollapse,
  onConfirmDelete,
  onCancelDelete,
  onDelete,
  onSaveToLibrary,
  onUpdate,
}: {
  exercise: Exercise;
  index: number;
  isExpanded: boolean;
  isConfirmingDelete: boolean;
  showSaveToLibrary?: boolean;
  showDragHandle?: boolean;
  isDragging?: boolean;
  isDragOver?: boolean;
  onDragHandleStart?: (event: DragEvent) => void;
  onDragHandleEnd?: () => void;
  onDragOver?: (event: DragEvent) => void;
  onDragLeave?: () => void;
  onDrop?: (event: DragEvent) => void;
  onExpand: () => void;
  onCollapse: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  onSaveToLibrary?: () => void;
  onUpdate: (field: keyof Exercise, value: Exercise[keyof Exercise]) => void;
}) {
  const { t } = useTranslation();
  const displayName = exercise.name || t('personal.exercise.defaultName', { number: index + 1 });

  return (
    <div
      className={`rounded-xl border p-4 sm:p-5 transition-colors ${
        isExpanded ? 'bg-white border-accent-200 shadow-sm' : 'bg-dark-50 border-dark-200'
      } ${isDragging ? 'opacity-50' : ''} ${isDragOver ? 'border-accent-400 ring-2 ring-accent-200' : ''}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {isConfirmingDelete ? (
        <div className="py-1">
          <p className="text-dark-700 font-medium mb-4">
            {t('personal.workouts.deleteExerciseConfirm', { name: displayName })}
          </p>
          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <button
              type="button"
              onClick={onCancelDelete}
              className="flex-1 px-4 py-2 rounded-lg border-2 border-dark-200 text-dark-700 font-semibold hover:bg-dark-50 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="flex-1 px-4 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white font-semibold transition-colors shadow-medium"
            >
              {t('common.delete')}
            </button>
          </div>
        </div>
      ) : !isExpanded ? (
        <div className="flex items-start justify-between gap-3">
          {showDragHandle && onDragHandleStart && (
            <button
              type="button"
              draggable
              onDragStart={onDragHandleStart}
              onDragEnd={onDragHandleEnd}
              className="mt-0.5 shrink-0 rounded-md p-1 text-dark-400 hover:bg-dark-100 hover:text-dark-600 cursor-grab active:cursor-grabbing touch-none"
              aria-label={t('personal.workouts.dragToReorder')}
              title={t('personal.workouts.dragToReorder')}
            >
              <GripVertical className="w-4 h-4" />
            </button>
          )}
          <button type="button" onClick={onExpand} className="min-w-0 flex-1 text-left">
            <p className="font-semibold text-dark-900 truncate">{displayName}</p>
            <p className="text-sm text-dark-500 mt-0.5">
              {t('personal.workouts.setsRepsSummary', { sets: exercise.sets, reps: exercise.reps })}
              {exercise.rest ? ` · ${t('personal.workouts.restSummary', { rest: exercise.rest })}` : ''}
              {exercise.weight ? ` · ${exercise.weight}` : ''}
            </p>
          </button>
          <div className="flex gap-1.5 shrink-0">
            {showSaveToLibrary && onSaveToLibrary && (
              <button
                type="button"
                onClick={onSaveToLibrary}
                disabled={!exercise.name || !exercise.sets || !exercise.reps}
                className="p-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg transition-colors shadow-medium disabled:opacity-50 disabled:cursor-not-allowed"
                title={t('personal.workouts.saveToLibrary')}
              >
                <Copy className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onExpand}
              className="p-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition-colors shadow-medium"
              title={t('personal.workouts.editExercise')}
            >
              <Edit2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onConfirmDelete}
              className="p-2 bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors shadow-medium"
              title={t('personal.workouts.deleteExercise')}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-base font-semibold uppercase text-accent-700">{displayName}</p>
            <div className="flex gap-1.5 shrink-0">
              {showSaveToLibrary && onSaveToLibrary && (
                <button
                  type="button"
                  onClick={onSaveToLibrary}
                  disabled={!exercise.name || !exercise.sets || !exercise.reps}
                  className="p-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg transition-colors shadow-medium disabled:opacity-50 disabled:cursor-not-allowed"
                  title={t('personal.workouts.saveToLibrary')}
                >
                  <Copy className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onConfirmDelete}
                className="p-2 bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors shadow-medium"
                title={t('personal.workouts.deleteExercise')}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <ExerciseImageUpload
            imageUrl={exercise.imageUrl}
            onChange={(url) => onUpdate('imageUrl', url)}
          />
          {exercise.name.trim().length >= 3 && (
            <ExerciseImageSuggestions
              exerciseName={exercise.name}
              selectedImageUrl={exercise.imageUrl}
              onSelect={(url) => onUpdate('imageUrl', url)}
            />
          )}

          <div>
            <label className="block text-sm font-semibold text-dark-700 mb-2">{t('personal.exercise.name')}</label>
            <input
              type="text"
              required
              value={exercise.name}
              onChange={(e) => onUpdate('name', e.target.value)}
              className="input-modern"
              placeholder={t('personal.exercise.namePlaceholder')}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-sm font-semibold text-dark-700 mb-2">{t('personal.exercise.sets')}</label>
              <input
                type="number"
                required
                min={1}
                value={exercise.sets}
                onChange={(e) => onUpdate('sets', parseInt(e.target.value, 10) || 1)}
                className="input-modern"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-dark-700 mb-2">{t('personal.exercise.reps')}</label>
              <input
                type="text"
                required
                value={exercise.reps}
                onChange={(e) => onUpdate('reps', e.target.value)}
                className="input-modern"
                placeholder={t('personal.exercise.repsPlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-dark-700 mb-2">{t('personal.exercise.rest')}</label>
              <input
                type="text"
                value={exercise.rest}
                onChange={(e) => onUpdate('rest', e.target.value)}
                className="input-modern"
                placeholder={t('personal.exercise.restPlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-dark-700 mb-2">{t('personal.exercise.weight')}</label>
              <input
                type="text"
                value={exercise.weight}
                onChange={(e) => onUpdate('weight', e.target.value)}
                className="input-modern"
                placeholder={t('personal.exercise.weightPlaceholder')}
              />
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-dark-100">
            <p className="text-xs font-semibold uppercase tracking-wide text-dark-400">
              {t('personal.exercise.mediaOptional')}
            </p>
            <div>
              <label className="block text-sm font-semibold text-dark-700 mb-2">{t('personal.exercise.videoUrl')}</label>
              <input
                type="url"
                value={exercise.videoUrl}
                onChange={(e) => onUpdate('videoUrl', e.target.value)}
                className="input-modern"
                placeholder={t('personal.exercise.videoPlaceholder')}
              />
              <ExerciseVideoSuggestions
                exerciseName={exercise.name}
                selectedVideoUrl={exercise.videoUrl}
                onSelect={(url) => onUpdate('videoUrl', url)}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark-700 mb-2">{t('personal.exercise.notes')}</label>
            <textarea
              value={exercise.notes}
              onChange={(e) => onUpdate('notes', e.target.value)}
              className="input-modern"
              rows={2}
              placeholder={t('personal.exercise.notesPlaceholder')}
            />
          </div>

          <button
            type="button"
            onClick={onCollapse}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-accent-500 hover:bg-accent-600 text-white text-sm font-semibold transition-colors"
          >
            {t('common.save')}
          </button>
        </div>
      )}
    </div>
  );
}

function AddWorkoutModal({
  students, 
  workouts,
  preSelectedStudentId,
  preSelectedDayOfWeek,
  onClose, 
  onSuccess 
}: { 
  students: Student[]; 
  workouts: Workout[];
  preSelectedStudentId?: string;
  preSelectedDayOfWeek?: string;
  onClose: () => void; 
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const daysOfWeek = useWeekdayOptions(true);
  const [formData, setFormData] = useState({
    studentId: preSelectedStudentId || '',
    name: '',
    daysOfWeek: (preSelectedDayOfWeek ? [preSelectedDayOfWeek] : []) as string[],
    description: '',
  });

  // Dias que já têm treino para o aluno selecionado (para indicar no grid)
  const daysWithExistingWorkout = formData.studentId
    ? workouts
        .filter((w) => w.studentId === formData.studentId)
        .map((w) => w.dayOfWeek)
    : [];
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [sectionOrder, setSectionOrder] = useState<ExerciseCategory[]>([...DEFAULT_WORKOUT_SECTION_ORDER]);
  const [expandedExerciseIndex, setExpandedExerciseIndex] = useState<number | null>(null);
  const [exerciseToDeleteIndex, setExerciseToDeleteIndex] = useState<number | null>(null);
  const [showExerciseLibrary, setShowExerciseLibrary] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');
  const [recentlyAddedKey, setRecentlyAddedKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const exerciseCatalog = useMemo(() => buildExerciseCatalog(workouts), [workouts]);
  const filteredLibraryExercises = useMemo(
    () => filterExerciseCatalog(exerciseCatalog, librarySearch, '', workouts),
    [exerciseCatalog, librarySearch, workouts]
  );

  const toggleDay = (day: string) => {
    const alreadyAllocated = daysWithExistingWorkout.includes(day);
    setFormData(prev => {
      if (prev.daysOfWeek.includes(day)) {
        return { ...prev, daysOfWeek: prev.daysOfWeek.filter(d => d !== day) };
      }
      if (alreadyAllocated) return prev; // não permite selecionar dia já alocado
      return { ...prev, daysOfWeek: [...prev.daysOfWeek, day] };
    });
  };

  // Ao trocar de aluno, remove da seleção os dias que já têm treino para o novo aluno
  useEffect(() => {
    if (!formData.studentId) return;
    const allocated = workouts
      .filter((w) => w.studentId === formData.studentId)
      .map((w) => w.dayOfWeek);
    if (allocated.length === 0) return;
    setFormData(prev => ({
      ...prev,
      daysOfWeek: prev.daysOfWeek.filter(d => !allocated.includes(d)),
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- só reagir à troca de aluno
  }, [formData.studentId]);

  const addExercise = (category: ExerciseCategory = 'STRENGTH') => {
    const nextIndex = exercises.length;
    setExercises([...exercises, createDefaultExercise(category, nextIndex)]);
    setExpandedExerciseIndex(nextIndex);
  };

  const removeExercise = (index: number) => {
    setExercises(exercises.filter((_, i) => i !== index));
    setExerciseToDeleteIndex(null);
    if (expandedExerciseIndex === index) setExpandedExerciseIndex(null);
    else if (expandedExerciseIndex !== null && expandedExerciseIndex > index) setExpandedExerciseIndex(expandedExerciseIndex - 1);
  };

  const addFromLibrary = (exercise: CatalogExercise) => {
    const nextIndex = exercises.length;

    setExercises((prev) => [
      ...prev,
      {
        name: exercise.name,
        sets: exercise.sets,
        reps: exercise.reps,
        rest: exercise.rest || '',
        weight: exercise.weight || '',
        notes: exercise.notes || '',
        videoUrl: exercise.videoUrl || '',
        imageUrl: exercise.imageUrl || '',
        order: prev.length,
        category: 'STRENGTH',
      },
    ]);
    setExpandedExerciseIndex(nextIndex);
    setExerciseToDeleteIndex(null);
    setRecentlyAddedKey(exercise.key);
    window.setTimeout(() => setRecentlyAddedKey((current) => (current === exercise.key ? null : current)), 1500);
  };

  const closeExerciseLibrary = () => {
    setShowExerciseLibrary(false);
    setLibrarySearch('');
    setRecentlyAddedKey(null);
  };

  const updateExercise = (index: number, field: keyof Exercise, value: any) => {
    const updated = [...exercises];
    updated[index] = { ...updated[index], [field]: value };
    setExercises(updated);
  };

  const reorderExerciseInCategory = (category: ExerciseCategory, fromPos: number, toPos: number) => {
    setExercises((prev) => reorderExercisesInCategory(prev, category, fromPos, toPos));
    setExpandedExerciseIndex(null);
    setExerciseToDeleteIndex(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (formData.daysOfWeek.length === 0) {
      setError(t('errors.selectOneDayRequired'));
      return;
    }

    if (countExercisesForCategory(exercises, 'STRENGTH') === 0) {
      setError(t('errors.addOneExercise'));
      return;
    }

    setError('');
    setLoading(true);

    try {
      // Criar um treino para cada dia selecionado
      const promises = formData.daysOfWeek.map(day =>
        api.post('/workouts', {
          studentId: formData.studentId,
          name: formData.name,
          dayOfWeek: day,
          description: formData.description,
          sectionOrder,
          exercises: buildExercisesForSave(exercises, sectionOrder),
        })
      );

      await Promise.all(promises);
      onSuccess();
    } catch (err: any) {
      setError(err.response?.data?.error || t('errors.createWorkout'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal>
      <>
        <div
          className={`modal-overlay ${showExerciseLibrary ? 'pointer-events-none' : ''}`}
          aria-hidden={showExerciseLibrary}
        >
          <div
            className={`modal-panel modal-panel-lg ${showExerciseLibrary ? 'pointer-events-none select-none opacity-50' : ''}`}
          >
            <div className="modal-panel-header">
              <h3 className="modal-title">{t('personal.workouts.createTitle')}</h3>
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 p-2 text-dark-400 hover:text-dark-900 hover:bg-dark-100 rounded-lg transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="modal-panel-body">
              <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={preSelectedStudentId ? 'hidden' : ''} aria-hidden={preSelectedStudentId ? true : undefined}>
              <label className="block text-sm font-semibold text-dark-700 mb-2">
                {t('common.student')} *
              </label>
              <CustomSelect
                value={formData.studentId}
                onChange={(studentId) => setFormData({ ...formData, studentId })}
                options={students.map((s) => ({ value: s.id, label: s.name }))}
                placeholder={t('personal.workouts.selectStudentPlaceholder')}
                aria-label={t('common.student')}
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-dark-700 mb-3">
                {t('personal.workouts.weekdaysMulti')}
              </label>
              {formData.studentId && daysWithExistingWorkout.length > 0 && (
                <p className="text-xs text-dark-500 mb-2">
                  {t('personal.workouts.daysAlreadyAllocated')}
                </p>
              )}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {daysOfWeek.map((day) => {
                  const hasExisting = daysWithExistingWorkout.includes(day.value);
                  const isSelected = formData.daysOfWeek.includes(day.value);
                  const disabled = hasExisting;
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleDay(day.value)}
                      disabled={disabled}
                      title={disabled ? t('personal.workouts.dayAlreadyAllocated') : undefined}
                      className={`px-4 py-3 rounded-lg font-semibold text-sm transition-all flex flex-col items-center gap-0.5 ${
                        disabled
                          ? 'bg-blue-50 text-blue-600 border-2 border-blue-200 cursor-not-allowed opacity-90'
                          : isSelected
                            ? 'bg-gradient-accent text-white shadow-medium'
                            : 'bg-dark-50 text-dark-600 hover:bg-dark-100'
                      }`}
                    >
                      <span>{day.label}</span>
                      {hasExisting && (
                        <span className="text-[10px] font-medium opacity-90">{t('personal.workouts.alreadyAllocated')}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              {formData.daysOfWeek.length === 0 && (
                <p className="text-xs text-red-500 mt-2">{t('personal.workouts.selectOneDayError')}</p>
              )}
              {formData.daysOfWeek.length > 1 && (
                <p className="text-xs text-green-600 mt-2">
                  ✓ {t('personal.workouts.replicateDays', { count: formData.daysOfWeek.length })}
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark-700 mb-2">
              {t('personal.workouts.workoutName')}
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="input-modern"
              placeholder={t('personal.workouts.workoutNamePlaceholder')}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark-700 mb-2">
              {t('personal.workouts.description')}
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="input-modern"
              rows={2}
              placeholder={t('personal.workouts.descriptionPlaceholder')}
            />
          </div>

          <WorkoutExerciseSectionsBlock
            sectionOrder={sectionOrder}
            onSectionOrderChange={setSectionOrder}
            exercises={exercises}
            expandedExerciseIndex={expandedExerciseIndex}
            exerciseToDeleteIndex={exerciseToDeleteIndex}
            onAdd={addExercise}
            onExpand={setExpandedExerciseIndex}
            onCollapse={() => setExpandedExerciseIndex(null)}
            onConfirmDelete={setExerciseToDeleteIndex}
            onCancelDelete={() => setExerciseToDeleteIndex(null)}
            onDelete={removeExercise}
            onUpdate={updateExercise}
            onReorderExercise={reorderExerciseInCategory}
            strengthHeaderActions={
              <button
                type="button"
                onClick={() => setShowExerciseLibrary(true)}
                className="px-4 py-2 bg-indigo-50 text-indigo-700 font-semibold text-sm rounded-lg hover:bg-indigo-100 transition-colors inline-flex items-center gap-2"
              >
                <Dumbbell className="w-4 h-4" />
                {t('personal.workouts.exerciseLibrary', { count: exerciseCatalog.length })}
              </button>
            }
          />

            <div className="flex flex-col-reverse sm:flex-row gap-3 pt-4 border-t border-dark-100">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 border-2 border-dark-200 text-dark-700 font-semibold rounded-xl hover:bg-dark-50 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={
                loading ||
                countExercisesForCategory(exercises, 'STRENGTH') === 0 ||
                formData.daysOfWeek.length === 0
              }
              className="flex-1 btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading
                ? t('common.creating')
                : formData.daysOfWeek.length > 1
                  ? t('personal.createWorkouts', { count: formData.daysOfWeek.length })
                  : t('personal.createWorkout')}
            </button>
            </div>
              </form>
            </div>
          </div>
        </div>

        {showExerciseLibrary && (
          <div className="modal-overlay-nested pointer-events-auto">
            <div
              className="modal-panel modal-panel-lg pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="modal-panel-header">
                <div>
                  <h3 className="modal-title">{t('personal.workouts.exerciseLibraryTitle')}</h3>
                  <p className="text-sm text-dark-500 mt-1">
                    {t('personal.workouts.exerciseLibraryAddedCount', { count: exercises.length })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeExerciseLibrary}
                  className="shrink-0 p-2 text-dark-400 hover:text-dark-900 hover:bg-dark-100 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="modal-panel-body">
                <p className="text-sm text-dark-500 mb-4">
                  {t('personal.workouts.exerciseLibrarySelectHint')}
                </p>

                <div className="flex items-center gap-2.5 input-modern px-3 py-2.5 mb-4 focus-within:border-accent-500 focus-within:ring-4 focus-within:ring-accent-500/15">
                  <Search className="w-4 h-4 text-dark-400 shrink-0 pointer-events-none" aria-hidden />
                  <input
                    type="search"
                    value={librarySearch}
                    onChange={(e) => setLibrarySearch(e.target.value)}
                    placeholder={t('personal.workouts.exerciseLibrarySearchPlaceholder')}
                    className="flex-1 min-w-0 bg-transparent border-0 outline-none p-0 text-sm font-medium text-dark-900 placeholder:text-dark-400"
                  />
                </div>

                {filteredLibraryExercises.length === 0 ? (
                  <div className="text-center py-8">
                    <Dumbbell className="w-12 h-12 text-dark-300 mx-auto mb-3" />
                    <p className="text-dark-500">{t('personal.workouts.exerciseLibraryEmpty')}</p>
                    <p className="text-sm text-dark-400 mt-1">
                      {t('personal.workouts.exerciseLibraryEmptyHint')}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredLibraryExercises.map((exercise) => {
                      const wasAdded = recentlyAddedKey === exercise.key;

                      return (
                        <div
                          key={exercise.key}
                          className="flex items-start gap-3 rounded-xl bg-dark-50 p-4 border border-dark-100"
                        >
                          <div className="min-w-0 flex-1">
                            <h4 className="font-semibold text-dark-900">{exercise.name}</h4>
                            <p className="text-sm text-dark-600 mt-1">
                              {t('personal.workouts.setsRepsSummary', {
                                sets: exercise.sets,
                                reps: exercise.reps,
                              })}
                              {exercise.rest ? ` · ${t('personal.workouts.restSummary', { rest: exercise.rest })}` : ''}
                              {exercise.weight ? ` · ${exercise.weight}` : ''}
                            </p>
                            <p className="text-xs text-dark-500 mt-2">
                              {t('personal.workouts.exerciseLibraryUsage', { count: exercise.usageCount })}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              addFromLibrary(exercise);
                            }}
                            className={`shrink-0 px-3 py-2 font-semibold text-sm rounded-lg transition-colors inline-flex items-center gap-1.5 ${
                              wasAdded
                                ? 'bg-green-50 text-green-700'
                                : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                            }`}
                          >
                            {wasAdded ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                            {wasAdded ? t('personal.workouts.addedFromLibrary') : t('personal.workouts.addFromLibrary')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-4 mt-4 border-t border-dark-100">
                  <button
                    type="button"
                    onClick={closeExerciseLibrary}
                    className="w-full btn-primary"
                  >
                    {t('personal.workouts.exerciseLibraryDone', { count: exercises.length })}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    </ModalPortal>
  );
}

function EditWorkoutModal({
  workout,
  students,
  onClose, 
  onSuccess 
}: { 
  workout: Workout;
  students: Student[];
  onClose: () => void; 
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const daysOfWeek = useWeekdayOptions(true);
  const [formData, setFormData] = useState({
    studentId: workout.studentId,
    name: workout.name,
    dayOfWeek: workout.dayOfWeek,
    description: workout.description || '',
  });
  const [expandedExerciseIndex, setExpandedExerciseIndex] = useState<number | null>(null);
  const [exerciseToDeleteIndex, setExerciseToDeleteIndex] = useState<number | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>(
    workout.exercises?.map(ex => ({
      name: ex.name,
      sets: ex.sets,
      reps: ex.reps,
      rest: ex.rest || '',
      weight: ex.weight || '',
      notes: ex.notes || '',
      videoUrl: ex.videoUrl || '',
      imageUrl: ex.imageUrl || '',
      order: ex.order,
      category: exerciseCategoryOf(ex as Exercise),
    })) || []
  );
  const [sectionOrder, setSectionOrder] = useState<ExerciseCategory[]>(
    normalizeSectionOrder(workout.sectionOrder)
  );
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const addExercise = (category: ExerciseCategory = 'STRENGTH') => {
    const nextIndex = exercises.length;
    setExercises([...exercises, createDefaultExercise(category, nextIndex)]);
    setExpandedExerciseIndex(nextIndex);
  };

  const removeExercise = (index: number) => {
    setExercises(exercises.filter((_, i) => i !== index));
    setExerciseToDeleteIndex(null);
    if (expandedExerciseIndex === index) setExpandedExerciseIndex(null);
    else if (expandedExerciseIndex !== null && expandedExerciseIndex > index) setExpandedExerciseIndex(expandedExerciseIndex - 1);
  };

  const updateExercise = (index: number, field: keyof Exercise, value: any) => {
    const updated = [...exercises];
    updated[index] = { ...updated[index], [field]: value };
    setExercises(updated);
  };

  const reorderExerciseInCategory = (category: ExerciseCategory, fromPos: number, toPos: number) => {
    setExercises((prev) => reorderExercisesInCategory(prev, category, fromPos, toPos));
    setExpandedExerciseIndex(null);
    setExerciseToDeleteIndex(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.dayOfWeek) {
      setError(t('errors.selectDayRequired'));
      return;
    }

    if (countExercisesForCategory(exercises, 'STRENGTH') === 0) {
      setError(t('errors.addOneExercise'));
      return;
    }

    setError('');
    setLoading(true);

    try {
      await api.put(`/workouts/${workout.id}`, {
        ...formData,
        sectionOrder,
        exercises: buildExercisesForSave(exercises, sectionOrder),
      });
      onSuccess();
    } catch (err: any) {
      setError(err.response?.data?.error || t('errors.updateWorkout'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal>
      <div className="modal-overlay">
        <div className="modal-panel modal-panel-lg animate-scaleIn">
          <div className="modal-panel-header">
            <h3 className="modal-title">{t('personal.workouts.editTitle')}</h3>
            <button
              onClick={onClose}
              className="shrink-0 p-2 text-dark-400 hover:text-dark-900 hover:bg-dark-100 rounded-lg transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="modal-panel-body">
            <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4">
            <div className="hidden" aria-hidden="true">
              <label className="block text-sm font-semibold text-dark-700 mb-2">
                {t('personal.workouts.selectStudent')} *
              </label>
              <CustomSelect
                value={formData.studentId}
                onChange={(studentId) => setFormData({ ...formData, studentId })}
                options={students.map((s) => ({ value: s.id, label: s.name }))}
                placeholder={t('personal.workouts.selectStudentPlaceholder')}
                aria-label={t('common.student')}
              />
            </div>

            <div className="hidden" aria-hidden="true">
              <label className="block text-sm font-semibold text-dark-700 mb-3">
                {t('personal.workouts.weekdaySingle')}
              </label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {daysOfWeek.map((day) => (
                  <button
                    key={day.value}
                    type="button"
                    onClick={() => setFormData({ ...formData, dayOfWeek: day.value })}
                    className={`px-4 py-3 rounded-lg font-semibold text-sm transition-all ${
                      formData.dayOfWeek === day.value
                        ? 'bg-gradient-accent text-white shadow-medium'
                        : 'bg-dark-50 text-dark-600 hover:bg-dark-100'
                    }`}
                  >
                    {day.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark-700 mb-2">
              {t('personal.workouts.workoutName')}
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="input-modern"
              placeholder={t('personal.workouts.workoutNamePlaceholder')}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark-700 mb-2">
              {t('personal.workouts.description')}
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="input-modern"
              rows={2}
              placeholder={t('personal.workouts.descriptionPlaceholder')}
            />
          </div>

          <WorkoutExerciseSectionsBlock
            sectionOrder={sectionOrder}
            onSectionOrderChange={setSectionOrder}
            exercises={exercises}
            expandedExerciseIndex={expandedExerciseIndex}
            exerciseToDeleteIndex={exerciseToDeleteIndex}
            onAdd={addExercise}
            onExpand={setExpandedExerciseIndex}
            onCollapse={() => setExpandedExerciseIndex(null)}
            onConfirmDelete={setExerciseToDeleteIndex}
            onCancelDelete={() => setExerciseToDeleteIndex(null)}
            onDelete={removeExercise}
            onUpdate={updateExercise}
            onReorderExercise={reorderExerciseInCategory}
          />

          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-4 border-t border-dark-100">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 border-2 border-dark-200 text-dark-700 font-semibold rounded-xl hover:bg-dark-50 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={
                loading ||
                countExercisesForCategory(exercises, 'STRENGTH') === 0 ||
                !formData.dayOfWeek
              }
              className="flex-1 btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? t('common.saving') : t('common.saveChanges')}
            </button>
          </div>
            </form>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

