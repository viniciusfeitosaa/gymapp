import { useTranslation } from 'react-i18next';
import { APPLE_STANDARD_EULA_URL, PRIVACY_POLICY_URL, TERMS_OF_USE_URL } from '../lib/legalUrls';

type Props = {
  className?: string;
};

export function SubscriptionLegalDisclosure({ className = '' }: Props) {
  const { t } = useTranslation();

  return (
    <div className={`text-center text-[9px] leading-tight text-dark-500 ${className}`}>
      <p className="inline-flex max-w-full flex-nowrap items-center justify-center gap-x-1.5">
        <a
          href={PRIVACY_POLICY_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="whitespace-nowrap text-accent-600 font-medium hover:underline"
        >
          {t('legal.privacy')}
        </a>
        <span className="text-dark-300">·</span>
        <a
          href={TERMS_OF_USE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="whitespace-nowrap text-accent-600 font-medium hover:underline"
        >
          {t('legal.terms')}
        </a>
        <span className="text-dark-300">·</span>
        <a
          href={APPLE_STANDARD_EULA_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="whitespace-nowrap text-accent-600 font-medium hover:underline"
        >
          {t('legal.eula')}
        </a>
      </p>
    </div>
  );
}
