import { api } from './api';

export type BillingProvider = 'store' | 'asaas' | null;

export type SubscriptionStatus = {
  isPro: boolean;
  maxStudentsAllowed: number;
  billingProvider: BillingProvider;
  storeSubscriptionId: string | null;
  asaasSubscriptionId?: string | null;
  webCheckoutAvailable?: boolean;
  manageUrls: {
    ios: string;
    android: string;
    appStoreListing: string;
    playStoreListing: string;
  };
};

export type VerifyPurchasePayload = {
  platform: 'ios' | 'android';
  productId: string;
  receipt?: string;
  purchaseToken?: string;
};

export async function fetchSubscriptionStatus(): Promise<SubscriptionStatus> {
  const { data } = await api.get<SubscriptionStatus>('/subscription/status');
  return data;
}

export async function syncSubscription() {
  const { data } = await api.post('/subscription/sync');
  return data;
}

export async function createAsaasCheckout(): Promise<{ url: string }> {
  const { data } = await api.post<{ url: string }>('/subscription/create-checkout');
  return data;
}

export async function verifyPurchase(payload: VerifyPurchasePayload) {
  const { data } = await api.post('/subscription/verify-purchase', payload);
  return data;
}

export async function requestCancelInfo() {
  const { data } = await api.post('/subscription/cancel');
  return data as {
    message: string;
    code?: string;
    success?: boolean;
    manageUrls?: SubscriptionStatus['manageUrls'];
  };
}
