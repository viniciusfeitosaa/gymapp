import { detectDevicePlatform, type DevicePlatform } from './devicePlatform';

const PACKAGE = 'com.mygymcode.app';
const APP_STORE_ID = '6777093722';
const DEFAULT_APP_STORE_URL = `https://apps.apple.com/us/app/my-gym-code/id${APP_STORE_ID}`;
const WEB_ORIGIN = (import.meta.env.VITE_APP_URL || 'https://mygymcode.com').replace(/\/$/, '');

export function buildVincularWebUrl(personalId: string): string {
  return `${WEB_ORIGIN}/vincular?personal_id=${encodeURIComponent(personalId)}`;
}

export function buildVincularAppSchemeUrl(personalId: string): string {
  return `mygymcode://vincular?personal_id=${encodeURIComponent(personalId)}`;
}

/** Google Play pública — controlado por VITE_PLAY_STORE_ENABLED + VITE_PLAY_STORE_URL. */
export function isPlayStorePublished(): boolean {
  const flag = (import.meta.env.VITE_PLAY_STORE_ENABLED || '').trim().toLowerCase();
  if (flag === '0' || flag === 'false' || flag === 'no') return false;
  if (flag === '1' || flag === 'true' || flag === 'yes') {
    return Boolean(import.meta.env.VITE_PLAY_STORE_URL?.trim());
  }
  return Boolean(import.meta.env.VITE_PLAY_STORE_URL?.trim());
}

export function getPlayStoreUrl(personalId?: string): string | null {
  if (!isPlayStorePublished()) return null;
  const fromEnv = import.meta.env.VITE_PLAY_STORE_URL?.trim();
  const base = fromEnv || `https://play.google.com/store/apps/details?id=${PACKAGE}`;
  if (!personalId) return base;
  const referrer = encodeURIComponent(`personal_id=${personalId}`);
  return `${base}&referrer=${referrer}`;
}

export function getAppStoreUrl(): string {
  const fromEnv = import.meta.env.VITE_APP_STORE_URL?.trim();
  return fromEnv || DEFAULT_APP_STORE_URL;
}

/** Abre a App Store nativa (melhor no WhatsApp/Instagram do que https). */
export function getAppStoreItmsUrl(): string {
  return `itms-apps://apps.apple.com/app/id${APP_STORE_ID}`;
}

export function getStoreUrl(
  platform: Exclude<DevicePlatform, 'desktop'>,
  personalId?: string
): string | null {
  return platform === 'android' ? getPlayStoreUrl(personalId) : getAppStoreUrl();
}

export type MobileRedirectTarget = 'app-store' | 'play-store' | 'web-login';

export function getMobileRedirectTarget(): MobileRedirectTarget {
  const platform = detectDevicePlatform();
  if (platform === 'ios') return 'app-store';
  if (platform === 'android' && isPlayStorePublished()) return 'play-store';
  return 'web-login';
}

/** Redireciona o celular: iOS → App Store; Android publicado → Play; senão → login web. */
export function redirectToMobileStore(personalId?: string): MobileRedirectTarget {
  const target = getMobileRedirectTarget();

  if (target === 'app-store') {
    window.location.replace(getAppStoreItmsUrl());
    window.setTimeout(() => {
      if (document.visibilityState === 'visible') {
        window.location.replace(getAppStoreUrl());
      }
    }, 1200);
    return target;
  }

  if (target === 'play-store') {
    const playUrl = getPlayStoreUrl(personalId);
    if (playUrl) {
      window.location.replace(playUrl);
    }
    return target;
  }

  return target;
}

export function openStore(platform: Exclude<DevicePlatform, 'desktop'>, personalId?: string) {
  if (platform === 'ios') {
    window.location.href = getAppStoreItmsUrl();
    return;
  }
  const playUrl = getPlayStoreUrl(personalId);
  if (playUrl) {
    window.location.href = playUrl;
  }
}
