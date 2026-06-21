import { useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Upload, X, FileCheck2, Loader2, Trash2 } from 'lucide-react';
import { appLocaleToDateLocale } from '../i18n/dateLocale';

const MAX_BYTES = 5 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isAllowedMedicalFile(file: File): boolean {
  const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
  if (file.type && allowed.includes(file.type)) return true;
  return /\.(pdf|jpe?g|png|webp)$/i.test(file.name);
}

type MedicalReportDropzoneProps = {
  pendingFile: File | null;
  reportUrl: string | null;
  reportUpdatedAt?: string | null;
  deletingReport?: boolean;
  onFileSelected: (file: File) => void;
  onClearPending: () => void;
  onDeleteReport: () => void;
  onValidationError: (message: string) => void;
};

export function MedicalReportDropzone({
  pendingFile,
  reportUrl,
  reportUpdatedAt,
  deletingReport = false,
  onFileSelected,
  onClearPending,
  onDeleteReport,
  onValidationError,
}: MedicalReportDropzoneProps) {
  const { t, i18n } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const hasSavedReport = Boolean(reportUrl);
  const canUpload = !hasSavedReport || Boolean(pendingFile);

  const clearInput = () => {
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;

    if (hasSavedReport && !pendingFile) {
      onValidationError(t('student.profileMedical.deleteBeforeUpload'));
      clearInput();
      return;
    }

    if (!isAllowedMedicalFile(file)) {
      onValidationError(t('student.profileMedical.invalidType'));
      clearInput();
      return;
    }
    if (file.size > MAX_BYTES) {
      onValidationError(t('student.profileMedical.fileTooLarge'));
      clearInput();
      return;
    }

    onFileSelected(file);
  };

  const openPicker = () => {
    if (hasSavedReport && !pendingFile) {
      onValidationError(t('student.profileMedical.deleteBeforeUpload'));
      return;
    }
    inputRef.current?.click();
  };

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault();
    if (hasSavedReport && !pendingFile) return;
    setDragOver(true);
  };

  const handleDragLeave = (event: DragEvent) => {
    event.preventDefault();
    setDragOver(false);
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    handleFile(event.dataTransfer.files?.[0]);
  };

  const handleClear = () => {
    clearInput();
    onClearPending();
  };

  return (
    <div className="medical-dropzone-stack">
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={(event) => handleFile(event.target.files?.[0])}
      />

      {pendingFile ? (
        <div className="medical-dropzone medical-dropzone--filled">
          <div className="medical-dropzone__filled">
            <div className="medical-dropzone__file-card">
              <span className="medical-dropzone__file-icon" aria-hidden>
                <FileText className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-dark-900">{pendingFile.name}</p>
                <p className="text-xs text-dark-500">
                  {formatFileSize(pendingFile.size)} · {t('student.profileMedical.pendingHint')}
                </p>
              </div>
              <button
                type="button"
                onClick={handleClear}
                className="medical-dropzone__clear"
                aria-label={t('student.profileMedical.clearPending')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <button type="button" onClick={openPicker} className="medical-dropzone__secondary-action">
              {t('student.profileMedical.replaceFile')}
            </button>
          </div>
        </div>
      ) : canUpload ? (
        <div
          className={`medical-dropzone${dragOver ? ' medical-dropzone--active' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div className="medical-dropzone__target">
            <p className="medical-dropzone__title">
              {dragOver ? t('student.profileMedical.dropActive') : t('student.profileMedical.dropHint')}
            </p>
            <p className="medical-dropzone__subtitle">{t('student.profileMedical.dropSubhint')}</p>
            <button type="button" onClick={openPicker} className="medical-dropzone__choose-btn">
              <Upload className="h-3.5 w-3.5" aria-hidden />
              {t('student.profileMedical.chooseFile')}
            </button>
            <p className="medical-dropzone__limit">{t('student.profileMedical.fileHint')}</p>
            <p className="medical-dropzone__limit">{t('student.profileMedical.oneReportLimit')}</p>
          </div>
        </div>
      ) : (
        <div className="medical-dropzone medical-dropzone--locked">
          <div className="medical-dropzone__target">
            <p className="medical-dropzone__subtitle">{t('student.profileMedical.oneReportActive')}</p>
          </div>
        </div>
      )}

      {hasSavedReport && !pendingFile && (
        <div className="medical-dropzone__current-row">
          <a
            href={reportUrl!}
            target="_blank"
            rel="noopener noreferrer"
            className="medical-dropzone__current"
          >
            <span className="medical-dropzone__current-icon" aria-hidden>
              <FileCheck2 className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-dark-900 truncate">
                {t('student.profileMedical.viewCurrent')}
              </span>
              {reportUpdatedAt && (
                <span className="block text-xs text-dark-500">
                  {new Date(reportUpdatedAt).toLocaleDateString(appLocaleToDateLocale(i18n.language))}
                </span>
              )}
            </span>
            <FileText className="h-4 w-4 shrink-0 text-accent-600" aria-hidden />
          </a>
          <button
            type="button"
            onClick={onDeleteReport}
            disabled={deletingReport}
            className="medical-dropzone__delete"
            aria-label={t('student.profileMedical.deleteReport')}
          >
            {deletingReport ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </button>
        </div>
      )}
    </div>
  );
}
