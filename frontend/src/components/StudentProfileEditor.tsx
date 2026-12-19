import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Edit2, FileCheck2, FileText, Lock } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { BrDateInput } from './BrDateInput';
import { isoToBrDate } from '../lib/brDateInput';
import { resolveAssetUrl } from '../lib/resolveAssetUrl';
import { useWeekdayShortMap, type WeekdayValue } from '../i18n/useWeekdayOptions';
import { appLocaleToDateLocale } from '../i18n/dateLocale';
import { MedicalReportDropzone } from './MedicalReportDropzone';

export interface StudentProfileData {
  id: string;
  name: string;
  accessCode: string;
  phone?: string | null;
  email?: string | null;
  birthDate?: string | null;
  weight?: number | null;
  height?: number | null;
  trainingDays: string[];
  medicalReportUrl?: string | null;
  medicalConditionNote?: string | null;
  medicalReportUpdatedAt?: string | null;
}

type ProfileFormState = {
  name: string;
  email: string;
  phone: string;
  birthDate: string;
  weight: string;
  height: string;
  medicalConditionNote: string;
};

function profileToForm(profile: StudentProfileData): ProfileFormState {
  return {
    name: profile.name ?? '',
    email: profile.email ?? '',
    phone: profile.phone ?? '',
    birthDate: profile.birthDate ? profile.birthDate.slice(0, 10) : '',
    weight: profile.weight != null && profile.weight > 0 ? String(profile.weight) : '',
    height: profile.height != null && profile.height > 0 ? String(profile.height) : '',
    medicalConditionNote: profile.medicalConditionNote ?? '',
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

function extractApiError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const data = (err as { response?: { data?: { error?: string; message?: string } } }).response?.data;
    if (typeof data?.error === 'string' && data.error.trim()) return data.error;
    if (typeof data?.message === 'string' && data.message.trim()) return data.message;
  }
  return fallback;
}

function ProfileSummaryField({
  label,
  value,
  emptyLabel,
}: {
  label: string;
  value?: string | null;
  emptyLabel: string;
}) {
  return (
    <div className="profile-account__summary-row">
      <div className="min-w-0 flex-1">
        <p className="profile-account__summary-label">{label}</p>
        <p className={value ? 'profile-account__summary-value' : 'profile-account__summary-empty'}>
          {value || emptyLabel}
        </p>
      </div>
    </div>
  );
}

export function StudentProfileEditor({
  profile,
  onProfileUpdated,
}: {
  profile: StudentProfileData;
  onProfileUpdated: (student: StudentProfileData) => void;
}) {
  const { t, i18n } = useTranslation();
  const weekdayShort = useWeekdayShortMap();
  const { updateUser } = useAuth();

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ProfileFormState>(() => profileToForm(profile));
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [deletingReport, setDeletingReport] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!editing) {
      setForm(profileToForm(profile));
    }
  }, [profile, editing]);

  const trainingDaysLabel =
    profile.trainingDays?.length &&
    profile.trainingDays.map((d) => weekdayShort[d as WeekdayValue] || d).join(', ');

  const notProvided = t('personal.profile.notProvided');
  const birthDateLabel = profile.birthDate ? isoToBrDate(profile.birthDate.slice(0, 10)) : null;
  const weightLabel =
    profile.weight != null && profile.weight > 0 ? `${profile.weight} kg` : null;
  const heightLabel =
    profile.height != null && profile.height > 0 ? `${profile.height} cm` : null;

  const handleFileSelected = (file: File) => {
    setError('');
    setPendingFile(file);
  };

  const handleClearPending = () => {
    setPendingFile(null);
  };

  const handleCancelEdit = () => {
    setForm(profileToForm(profile));
    setPendingFile(null);
    setError('');
    setSuccess('');
    setEditing(false);
  };

  const handleDeleteReport = async () => {
    if (!window.confirm(t('student.profileMedical.deleteReportConfirm'))) return;

    setError('');
    setSuccess('');
    setDeletingReport(true);

    try {
      const response = await api.delete('/students/me/medical-report');
      const nextStudent = response.data?.student as StudentProfileData;
      onProfileUpdated(nextStudent);
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : undefined;
      setError(message || t('student.profileMedical.deleteReportError'));
    } finally {
      setDeletingReport(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);

    try {
      const weight = form.weight.trim() ? parseFloat(form.weight.replace(',', '.')) : null;
      const height = form.height.trim() ? parseFloat(form.height.replace(',', '.')) : null;

      const patchRes = await api.patch('/students/me/profile', {
        name: form.name.trim(),
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        birthDate: form.birthDate || null,
        weight: weight != null && !Number.isNaN(weight) ? weight : null,
        height: height != null && !Number.isNaN(height) ? height : null,
        medicalConditionNote: form.medicalConditionNote.trim() || null,
      });

      let nextStudent = patchRes.data?.student as StudentProfileData;

      if (pendingFile) {
        try {
          const fileData = await readFileAsDataUrl(pendingFile);
          const uploadRes = await api.post('/students/me/medical-report', {
            file: fileData,
            medicalConditionNote: form.medicalConditionNote.trim() || null,
          });
          nextStudent = uploadRes.data?.student as StudentProfileData;
          setPendingFile(null);
        } catch (uploadErr: unknown) {
          updateUser({
            name: nextStudent.name,
            email: nextStudent.email ?? undefined,
            phone: nextStudent.phone ?? undefined,
          });
          onProfileUpdated(nextStudent);
          setError(extractApiError(uploadErr, t('student.profileMedical.uploadError')));
          return;
        }
      }

      updateUser({
        name: nextStudent.name,
        email: nextStudent.email ?? undefined,
        phone: nextStudent.phone ?? undefined,
      });

      onProfileUpdated(nextStudent);
      setSuccess(t('student.profileSaved'));
      setEditing(false);
    } catch (err: unknown) {
      setError(extractApiError(err, t('errors.updateProfile')));
    } finally {
      setSaving(false);
    }
  };

  const reportUrl = profile.medicalReportUrl ? resolveAssetUrl(profile.medicalReportUrl) : null;

  return (
    <div className="profile-account">
      <div className="profile-account__header">
        <h4 className="text-base font-display font-bold text-dark-900">{t('student.infoSection')}</h4>
        {!editing && (
          <button
            type="button"
            onClick={() => {
              setError('');
              setSuccess('');
              setEditing(true);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-accent-200 bg-accent-50 px-3 py-2 text-xs font-semibold text-accent-700 transition-colors hover:bg-accent-100 md:text-sm"
          >
            <Edit2 className="h-3.5 w-3.5" />
            {t('common.edit')}
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {success}
        </div>
      )}

      {editing ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <div className="profile-account__field-grid">
            <div className="profile-account__field--full">
              <label className="profile-account__label" htmlFor="student-profile-name">
                {t('personal.profile.name')}
              </label>
              <input
                id="student-profile-name"
                className="input-modern"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                required
                minLength={3}
              />
            </div>

            <div className="profile-account__field--full">
              <label className="profile-account__label">{t('student.accessCode')}</label>
              <div className="profile-account__readonly" aria-readonly="true">
                <span className="profile-account__summary-value tracking-wider">{profile.accessCode}</span>
                <span
                  className="profile-account__readonly-badge profile-account__readonly-badge--icon"
                  aria-label={t('student.profileReadOnly')}
                  title={t('student.profileReadOnly')}
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden />
                </span>
              </div>
            </div>

            <div className="profile-account__field--full">
              <label className="profile-account__label" htmlFor="student-profile-email">
                {t('personal.profile.email')}
              </label>
              <input
                id="student-profile-email"
                type="email"
                className="input-modern"
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              />
            </div>

            <div className="profile-account__field--full">
              <label className="profile-account__label" htmlFor="student-profile-phone">
                {t('personal.profile.phone')}
              </label>
              <input
                id="student-profile-phone"
                type="tel"
                className="input-modern"
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              />
            </div>

            <div className="profile-account__field--full">
              <label className="profile-account__label">{t('student.birthDate')}</label>
              <BrDateInput
                value={form.birthDate}
                onChange={(iso) => setForm((prev) => ({ ...prev, birthDate: iso }))}
              />
            </div>

            <div>
              <label className="profile-account__label" htmlFor="student-profile-weight">
                {t('student.weight')}
              </label>
              <input
                id="student-profile-weight"
                type="number"
                step="0.1"
                min="0"
                className="input-modern"
                value={form.weight}
                onChange={(e) => setForm((prev) => ({ ...prev, weight: e.target.value }))}
                placeholder="kg"
              />
            </div>

            <div>
              <label className="profile-account__label" htmlFor="student-profile-height">
                {t('student.height')}
              </label>
              <input
                id="student-profile-height"
                type="number"
                step="1"
                min="0"
                className="input-modern"
                value={form.height}
                onChange={(e) => setForm((prev) => ({ ...prev, height: e.target.value }))}
                placeholder="cm"
              />
            </div>

            {trainingDaysLabel && (
              <div className="profile-account__field--full">
                <label className="profile-account__label">{t('student.trainingDays')}</label>
                <div className="profile-account__readonly" aria-readonly="true">
                  <span className="profile-account__summary-value">{trainingDaysLabel}</span>
                  <span
                    className="profile-account__readonly-badge profile-account__readonly-badge--icon"
                    aria-label={t('student.profileReadOnly')}
                    title={t('student.profileReadOnly')}
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden />
                  </span>
                </div>
              </div>
            )}
          </div>

          <section className="profile-account__section" aria-labelledby="student-medical-section">
            <h5 id="student-medical-section" className="profile-account__section-title">
              <span className="profile-account__section-icon" aria-hidden>
                <FileText className="h-4 w-4" />
              </span>
              {t('student.profileMedical.title')}
            </h5>
            <p className="text-sm text-dark-500 mb-4">{t('student.profileMedical.desc')}</p>

            <div className="space-y-4">
              <div>
                <textarea
                  id="student-medical-note"
                  className="input-modern min-h-[5.5rem] resize-y"
                  value={form.medicalConditionNote}
                  onChange={(e) => setForm((prev) => ({ ...prev, medicalConditionNote: e.target.value }))}
                  placeholder={t('student.profileMedical.conditionPlaceholder')}
                  maxLength={2000}
                  aria-label={t('student.profileMedical.conditionLabel')}
                />
              </div>

              <MedicalReportDropzone
                pendingFile={pendingFile}
                reportUrl={reportUrl}
                reportUpdatedAt={profile.medicalReportUpdatedAt ?? undefined}
                deletingReport={deletingReport}
                onFileSelected={handleFileSelected}
                onClearPending={handleClearPending}
                onDeleteReport={() => void handleDeleteReport()}
                onValidationError={setError}
              />
            </div>
          </section>

          <div className="profile-account__actions">
            <button
              type="button"
              onClick={handleCancelEdit}
              className="w-full rounded-xl border border-dark-200 px-4 py-3 text-sm font-semibold text-dark-700 transition-colors hover:bg-dark-50 sm:w-auto sm:py-2.5"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || form.name.trim().length < 3}
              className="btn-primary disabled:opacity-60"
            >
              {saving ? t('common.saving') : t('common.saveChanges')}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-5">
          <div className="profile-account__summary-group">
            <ProfileSummaryField label={t('personal.profile.name')} value={profile.name} emptyLabel={notProvided} />
            <ProfileSummaryField
              label={t('student.accessCode')}
              value={profile.accessCode}
              emptyLabel={notProvided}
            />
            <ProfileSummaryField label={t('personal.profile.email')} value={profile.email} emptyLabel={notProvided} />
            <ProfileSummaryField label={t('personal.profile.phone')} value={profile.phone} emptyLabel={notProvided} />
            <ProfileSummaryField label={t('student.birthDate')} value={birthDateLabel} emptyLabel={notProvided} />
            <ProfileSummaryField label={t('student.weight')} value={weightLabel} emptyLabel={notProvided} />
            <ProfileSummaryField label={t('student.height')} value={heightLabel} emptyLabel={notProvided} />
            {trainingDaysLabel && (
              <ProfileSummaryField
                label={t('student.trainingDays')}
                value={trainingDaysLabel}
                emptyLabel={notProvided}
              />
            )}
          </div>

          <section className="profile-account__section" aria-labelledby="student-medical-section-view">
            <h5 id="student-medical-section-view" className="profile-account__section-title">
              <span className="profile-account__section-icon" aria-hidden>
                <FileText className="h-4 w-4" />
              </span>
              {t('student.profileMedical.title')}
            </h5>

            <div className="space-y-4">
              <ProfileSummaryField
                label={t('student.profileMedical.conditionLabel')}
                value={profile.medicalConditionNote}
                emptyLabel={notProvided}
              />

              {reportUrl ? (
                <a
                  href={reportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="medical-dropzone__current flex w-full"
                >
                  <span className="medical-dropzone__current-icon" aria-hidden>
                    <FileCheck2 className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-dark-900">
                      {t('student.profileMedical.viewCurrent')}
                    </span>
                    {profile.medicalReportUpdatedAt && (
                      <span className="block text-xs text-dark-500">
                        {new Date(profile.medicalReportUpdatedAt).toLocaleDateString(
                          appLocaleToDateLocale(i18n.language)
                        )}
                      </span>
                    )}
                  </span>
                  <FileText className="h-4 w-4 shrink-0 text-accent-600" aria-hidden />
                </a>
              ) : (
                <p className="profile-account__summary-empty">{notProvided}</p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
