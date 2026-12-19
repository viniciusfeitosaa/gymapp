import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Crown, ExternalLink, Loader2, Smartphone, CreditCard } from 'lucide-react';
import {
  createAsaasCheckout,
  fetchSubscriptionStatus,
  requestCancelInfo,
  syncSubscription,
  type SubscriptionStatus,
} from '../services/subscription.service';
import { isNativeApp, nativePlatform } from '../lib/nativeStoreBilling';
import { getPurchaseErrorMessage } from '../lib/purchaseErrors';
import { openExternalUrl } from '../lib/openExternalUrl';
import { openNativeSubscriptionManagement, purchaseProSubscription } from '../lib/storePurchase';
import { storePlatformKey } from '../lib/storePlatformText';
import { SubscriptionLegalDisclosure } from './SubscriptionLegalDisclosure';

type Props = {
  isPro: boolean;
  onProActivated?: () => void;
};

function detectManagePlatform(): 'ios' | 'android' {
  if (isNativeApp()) {
    const p = nativePlatform();
    if (p === 'ios' || p === 'android') return p;
  }
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'android';
}

export function SubscriptionPanel({ isPro, onProActivated }: Props) {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<SubscriptionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchSubscriptionStatus();
      setStatus(data);
    } catch {
      setError(t('subscription.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus, isPro]);

  // Retorno do checkout Asaas (?subscription=success)
  useEffect(() => {
    if (isNativeApp()) return;
    if (searchParams.get('subscription') !== 'success') return;

    let cancelled = false;
    (async () => {
      setActionLoading(true);
      try {
        const result = (await syncSubscription()) as {
          activated?: boolean;
          isPro?: boolean;
        };
        if (cancelled) return;
        if (result.activated || result.isPro) {
          setMessage(t('subscription.activated'));
          await loadStatus();
          onProActivated?.();
        } else {
          setMessage(t('subscription.pendingActivation', 'Pagamento recebido. A ativação pode levar alguns segundos — atualize em instantes.'));
        }
      } catch {
        if (!cancelled) setError(t('subscription.loadError'));
      } finally {
        if (!cancelled) {
          setActionLoading(false);
          const next = new URLSearchParams(searchParams);
          next.delete('subscription');
          setSearchParams(next, { replace: true });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams, loadStatus, onProActivated, t]);

  const openManageSubscriptions = async () => {
    setActionLoading(true);
    setMessage('');
    setError('');
    try {
      if (status?.billingProvider === 'asaas') {
        const info = await requestCancelInfo();
        if (info.success) {
          setMessage(t('subscription.cancelled', 'Assinatura cancelada. Você volta ao plano Free.'));
          await loadStatus();
          onProActivated?.();
          return;
        }
        setMessage(info.message);
        return;
      }

      await openNativeSubscriptionManagement();
      const info = await requestCancelInfo();
      const platform = detectManagePlatform();
      const url =
        platform === 'ios' ? info.manageUrls?.ios : info.manageUrls?.android;
      if (url) await openExternalUrl(url);
      setMessage(t(storePlatformKey('subscription.cancelHint')));
    } catch (err: unknown) {
      const apiErr = err as {
        response?: { data?: { error?: string; manageUrls?: SubscriptionStatus['manageUrls'] } };
      };
      const urls = apiErr.response?.data?.manageUrls;
      if (urls) {
        const platform = detectManagePlatform();
        try {
          await openExternalUrl(platform === 'ios' ? urls.ios : urls.android);
          setMessage(t('subscription.cancelHint'));
        } catch {
          setError(t('subscription.openSettingsError'));
        }
      } else {
        setError(apiErr.response?.data?.error || t('subscription.openDeviceSettings'));
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubscribe = async () => {
    setActionLoading(true);
    setMessage('');
    setError('');

    try {
      // Apps nativos: App Store / Google Play (regra Apple)
      if (isNativeApp()) {
        await purchaseProSubscription();
        setMessage(t('subscription.activated'));
        await loadStatus();
        onProActivated?.();
        return;
      }

      // Navegador: checkout Asaas
      try {
        const { url } = await createAsaasCheckout();
        window.location.href = url;
        return;
      } catch (asaasErr: unknown) {
        const apiErr = asaasErr as {
          response?: { data?: { error?: string; code?: string }; status?: number };
        };
        const code = apiErr.response?.data?.code;
        if (code === 'CPF_REQUIRED') {
          setError(
            apiErr.response?.data?.error ||
              'Cadastre seu CPF nas informações da conta para assinar o Pro.'
          );
          return;
        }
        if (code === 'ASAAS_NOT_CONFIGURED' || apiErr.response?.status === 503) {
          // Fallback: links das lojas se Asaas não estiver configurado
          const urls = status?.manageUrls;
          const platform = detectManagePlatform();
          const listing =
            platform === 'ios'
              ? urls?.appStoreListing || import.meta.env.VITE_APP_STORE_URL
              : urls?.playStoreListing || import.meta.env.VITE_PLAY_STORE_URL;
          if (listing) {
            window.open(listing, '_blank', 'noopener,noreferrer');
            setMessage(t('subscription.storeMessage'));
            return;
          }
        }
        throw asaasErr;
      }
    } catch (err: unknown) {
      setError(getPurchaseErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border-2 border-dark-200 bg-dark-50/50 p-5">
        <div className="flex items-center gap-2 text-dark-500 text-sm py-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          {t('subscription.loadingPlan')}
        </div>
      </div>
    );
  }

  if (isPro) {
    return (
      <div className="rounded-xl border-2 border-dark-200 bg-dark-50/50 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-amber-100 text-amber-600">
            <Crown className="w-4 h-4" />
          </span>
          <h5 className="font-display font-bold text-amber-800">{t('subscription.proActive')}</h5>
        </div>
        <ul className="space-y-2 text-sm text-dark-600">
          <li className="flex items-center gap-2">
            <span className="text-emerald-500">✓</span> {t('subscription.unlimitedStudents')}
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

        <div className="space-y-4 border-t border-dark-200 pt-4">
          {status?.billingProvider === 'asaas' && (
            <p className="text-xs text-dark-400">
              {t('subscription.linkedToAsaas', 'Assinatura via cartão (Asaas).')}
            </p>
          )}
          {status?.storeSubscriptionId && status?.billingProvider !== 'asaas' && (
            <p className="text-xs text-dark-400">{t('subscription.linkedToStore')}</p>
          )}
          <button
            type="button"
            onClick={openManageSubscriptions}
            disabled={actionLoading}
            className="inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-amber-300 bg-white text-amber-900 text-sm font-semibold hover:bg-amber-50 transition-colors disabled:opacity-60 sm:w-auto"
          >
            {actionLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ExternalLink className="w-4 h-4" />
            )}
            {t('subscription.manageOrCancel')}
          </button>
          <SubscriptionLegalDisclosure />
          {message && <p className="text-sm text-emerald-700">{message}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border-2 border-accent-200 bg-gradient-to-br from-accent-50 to-white p-5">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h5 className="font-display font-bold text-dark-900 flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-500" />
              {t('subscription.proPlan')}
            </h5>
            <p className="text-sm text-dark-500 mt-1">{t('subscription.proSubtitle')}</p>
          </div>
        </div>
        <div className="rounded-lg bg-white/80 border border-accent-100 p-3 mb-4 text-sm text-dark-700 space-y-1">
          <p>
            <strong>{t('subscription.productName')}</strong>
          </p>
          <p>{t('subscription.autoRenew')}</p>
          {!isNativeApp() && (
            <p className="text-dark-500">R$ 29,90/mês via cartão (Asaas)</p>
          )}
        </div>
        <ul className="space-y-1.5 text-sm text-dark-600 mb-4">
          <li className="flex items-center gap-2">
            <span className="text-emerald-500">✓</span> {t('subscription.benefitUnlimited')}
          </li>
          <li className="flex items-center gap-2">
            <span className="text-emerald-500">✓</span> {t('subscription.benefitAllFeatures')}
          </li>
          <li className="flex items-center gap-2">
            <span className="text-emerald-500">✓</span>{' '}
            {isNativeApp()
              ? t(storePlatformKey('subscription.benefitSecurePay'))
              : t('subscription.benefitSecurePayWeb', 'Pagamento seguro via Asaas')}
          </li>
        </ul>
        <button
          type="button"
          onClick={handleSubscribe}
          disabled={actionLoading}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-accent text-white font-semibold shadow-medium hover:opacity-95 transition-opacity disabled:opacity-60"
        >
          {actionLoading ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : isNativeApp() ? (
            <>
              <Smartphone className="w-5 h-5" />
              {t('subscription.subscribeNow')}
            </>
          ) : (
            <>
              <CreditCard className="w-5 h-5" />
              {t('subscription.subscribeAsaas', 'Assinar Pro — R$ 29,90/mês')}
            </>
          )}
        </button>
        <SubscriptionLegalDisclosure className="mt-4" />
      </div>
      {!isNativeApp() && (
        <p className="text-xs text-dark-500 flex items-start gap-2">
          <Smartphone className="w-4 h-4 shrink-0 mt-0.5" />
          {t(
            'subscription.browserAsaasNote',
            'No navegador a assinatura é cobrada via Asaas. Nos apps iOS/Android, a cobrança é pela App Store ou Google Play.'
          )}
        </p>
      )}
      {message && <p className="text-sm text-emerald-700">{message}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
