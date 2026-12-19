const PERSONAL_ID_KEY = 'pendingPersonalId';
const PERSONAL_ID_DEFERRED_KEY = 'pendingPersonalIdDeferred';
const PERSONAL_ID_DEFERRED_AT_KEY = 'pendingPersonalIdDeferredAt';
const DEFERRED_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function storePendingPersonalId(personalId: string) {
  sessionStorage.setItem(PERSONAL_ID_KEY, personalId);
  localStorage.setItem(PERSONAL_ID_DEFERRED_KEY, personalId);
  localStorage.setItem(PERSONAL_ID_DEFERRED_AT_KEY, String(Date.now()));
}

export function readPendingPersonalId(): string | null {
  const fromSession = sessionStorage.getItem(PERSONAL_ID_KEY);
  if (fromSession) return fromSession;

  const deferred = localStorage.getItem(PERSONAL_ID_DEFERRED_KEY);
  const deferredAt = Number(localStorage.getItem(PERSONAL_ID_DEFERRED_AT_KEY) || '0');
  if (!deferred) return null;
  if (Date.now() - deferredAt > DEFERRED_TTL_MS) {
    clearPendingPersonalId();
    return null;
  }
  sessionStorage.setItem(PERSONAL_ID_KEY, deferred);
  return deferred;
}

export function clearPendingPersonalId() {
  sessionStorage.removeItem(PERSONAL_ID_KEY);
  localStorage.removeItem(PERSONAL_ID_DEFERRED_KEY);
  localStorage.removeItem(PERSONAL_ID_DEFERRED_AT_KEY);
}

/** Extrai personal_id de URLs web ou custom scheme mygymcode://vincular?personal_id= */
export function parsePersonalIdFromUrl(url: string): string | null {
  try {
    const normalized = url.includes('://') ? url : `https://dummy${url.startsWith('/') ? '' : '/'}${url}`;
    const parsed = new URL(normalized);
    const id = parsed.searchParams.get('personal_id') ?? parsed.searchParams.get('personalId');
    if (id && /^[0-9a-f-]{36}$/i.test(id)) return id;
    return null;
  } catch {
    return null;
  }
}

export async function initDeepLinkListener(onPersonalId: (id: string) => void) {
  try {
    const { App } = await import('@capacitor/app');
    const { isCapacitorApp } = await import('./capacitorApp');
    if (!isCapacitorApp()) return;

    const handle = (url: string) => {
      const id = parsePersonalIdFromUrl(url);
      if (id) {
        storePendingPersonalId(id);
        onPersonalId(id);
      }
    };

    const launch = await App.getLaunchUrl();
    if (launch?.url) handle(launch.url);

    await App.addListener('appUrlOpen', (event) => {
      if (event.url) handle(event.url);
    });
  } catch {
    // Capacitor App plugin indisponível (web dev)
  }
}
