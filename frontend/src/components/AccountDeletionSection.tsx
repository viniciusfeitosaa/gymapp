import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

type Props = {
  userType: 'personal' | 'student';
  onDelete: () => void;
};

export function AccountDeletionSection({ userType, onDelete }: Props) {
  const { t } = useTranslation();

  return (
    <div className="card-modern border border-red-100 p-3.5 md:p-4">
      <h4 className="mb-0.5 text-sm font-display font-bold text-dark-900">
        {t('account.deleteTitle')}
      </h4>
      <p className="mb-3 text-xs leading-snug text-dark-500">
        {userType === 'personal' ? t('account.deletePersonalDesc') : t('account.deleteStudentDesc')}
      </p>
      <button
        type="button"
        onClick={onDelete}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 sm:w-auto"
      >
        <Trash2 className="h-3.5 w-3.5" />
        {t('account.deleteButton')}
      </button>
    </div>
  );
}
