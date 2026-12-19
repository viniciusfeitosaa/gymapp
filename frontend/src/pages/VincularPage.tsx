import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GymCodeIcon } from '../components/GymCodeIcon';
import { LanguagePicker } from '../components/LanguagePicker';
import { isCapacitorApp } from '../lib/capacitorApp';
import { detectDevicePlatform } from '../lib/devicePlatform';
import { parsePersonalIdFromUrl, storePendingPersonalId } from '../lib/deepLink';
import {
  getAppStoreUrl,
  getMobileRedirectTarget,
  getPlayStoreUrl,
  isPlayStorePublished,
  openStore,
  redirectToMobileStore,
} from '../lib/smartAppLink';

export default function VincularPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const platform = useMemo(() => detectDevicePlatform(), []);
  const isMobileWeb = platform !== 'desktop' && !isCapacitorApp();
  const mobileTarget = useMemo(() => getMobileRedirectTarget(), []);
  const [redirected, setRedirected] = useState(false);

  const personalId = useMemo(() => {
    const fromQuery = searchParams.get('personal_id') ?? searchParams.get('personalId');
    if (fromQuery && /^[0-9a-f-]{36}$/i.test(fromQuery)) return fromQuery;
    return parsePersonalIdFromUrl(window.location.href);
  }, [searchParams]);

  useEffect(() => {
    if (personalId) {
      storePendingPersonalId(personalId);
    }

    if (isCapacitorApp()) {
      navigate('/login?tipo=aluno', { replace: true });
      return;
    }

    if (!isMobileWeb) return;

    const target = redirectToMobileStore(personalId ?? undefined);
    setRedirected(true);

    if (target === 'web-login') {
      navigate('/login?tipo=aluno', { replace: true });
    }
  }, [isMobileWeb, navigate, personalId]);

  const continueOnWeb = () => {
    navigate('/login?tipo=aluno', { replace: true });
  };

  const storeUrl = platform === 'ios' ? getAppStoreUrl() : getPlayStoreUrl(personalId ?? undefined);

  const storeLabel =
    platform === 'ios'
      ? t('vincular.iosStore')
      : platform === 'android'
        ? t('vincular.androidStore')
        : t('vincular.downloadApp');

  const mobileSubtitle =
    mobileTarget === 'app-store'
      ? t('vincular.redirectToStore')
      : mobileTarget === 'play-store'
        ? t('vincular.redirectToStore')
        : t('vincular.androidWebFallback');

  const showStoreButton = mobileTarget !== 'web-login' && storeUrl;

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-gradient-dark flex items-center justify-center p-3 md:p-4 relative">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-10 left-5 w-48 h-48 bg-primary-500/20 rounded-full blur-3xl" />
        <div className="absolute bottom-10 right-5 w-64 h-64 bg-accent-500/20 rounded-full blur-3xl" />
      </div>

      <div className="w-full max-w-md relative px-4">
        <div className="glass-effect rounded-2xl shadow-strong p-6 md:p-10 border border-white/10 relative">
          <div className="absolute top-4 right-4 z-30">
            <LanguagePicker />
          </div>

          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-accent rounded-2xl mb-4 shadow-medium">
              <GymCodeIcon size={36} className="text-white" />
            </div>
            <h1 className="text-2xl md:text-3xl font-display font-bold text-white mb-2">
              {t('vincular.title')}
            </h1>
            <p className="text-sm text-slate-400">
              {isMobileWeb ? mobileSubtitle : t('vincular.subtitle')}
            </p>
          </div>

          {isMobileWeb ? (
            <div className="flex flex-col items-center gap-4 py-2">
              {!redirected || mobileTarget === 'web-login' ? (
                <span className="w-10 h-10 border-2 border-white/20 border-t-accent-400 rounded-full animate-spin" />
              ) : null}

              {showStoreButton ? (
                <a
                  href={storeUrl}
                  className="btn-primary w-full text-center"
                  onClick={(e) => {
                    e.preventDefault();
                    openStore(platform as 'ios' | 'android', personalId ?? undefined);
                  }}
                >
                  {storeLabel}
                </a>
              ) : (
                <button type="button" onClick={continueOnWeb} className="btn-primary w-full">
                  {t('vincular.continueInBrowser')}
                </button>
              )}

              <p className="text-xs text-slate-500 text-center">
                {showStoreButton
                  ? t('vincular.storeFallbackHint')
                  : t('vincular.androidComingSoon')}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <a
                href={getAppStoreUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full block text-center px-4 py-3.5 rounded-xl font-semibold bg-dark-700/60 text-white border border-dark-600 hover:bg-dark-700 transition-colors"
              >
                {t('vincular.iosStore')}
              </a>
              {isPlayStorePublished() && getPlayStoreUrl(personalId ?? undefined) ? (
                <a
                  href={getPlayStoreUrl(personalId ?? undefined)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full block text-center px-4 py-3.5 rounded-xl font-semibold bg-dark-700/60 text-white border border-dark-600 hover:bg-dark-700 transition-colors"
                >
                  {t('vincular.androidStore')}
                </a>
              ) : (
                <p className="text-xs text-slate-500 text-center px-2">{t('vincular.androidComingSoon')}</p>
              )}
              <button type="button" onClick={continueOnWeb} className="btn-primary w-full">
                {t('vincular.continueInBrowser')}
              </button>
              <p className="text-xs text-slate-500 text-center pt-2">{t('vincular.desktopHint')}</p>
            </div>
          )}

          <p className="text-center text-xs text-slate-500 mt-6">
            <Link to="/login?tipo=aluno" className="text-accent-400 hover:text-accent-300">
              {t('vincular.alreadyHaveAccount')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
