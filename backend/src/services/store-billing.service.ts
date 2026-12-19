/**
 * Validação de assinaturas App Store / Google Play.
 *
 * Produção (NODE_ENV=production):
 * - NUNCA aceita compra sem validação remota/criptográfica real.
 * - APPLE_SANDBOX / STORE_BILLING_SANDBOX_TRUST são ignorados.
 *
 * Credenciais necessárias em produção:
 * - iOS (recibo clássico): APPLE_APP_SHARED_SECRET
 * - iOS (JWS StoreKit 2 / transaction id): App Store Server API
 *   (APPLE_ISSUER_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY ou APPLE_PRIVATE_KEY_PATH)
 * - Android: GOOGLE_PLAY_PACKAGE_NAME + GOOGLE_PLAY_SERVICE_ACCOUNT_JSON
 *   (caminho para secrets/google-play-service-account.json)
 */

import crypto from 'crypto';
import fs from 'fs/promises';

const APPLE_PRODUCTION = 'https://buy.itunes.apple.com/verifyReceipt';
const APPLE_SANDBOX_URL = 'https://sandbox.itunes.apple.com/verifyReceipt';
const APPLE_API_PRODUCTION = 'https://api.storekit.itunes.apple.com';
const APPLE_API_SANDBOX = 'https://api.storekit-sandbox.itunes.apple.com';

export type StorePlatform = 'ios' | 'android';

export interface VerifyPurchaseInput {
  platform: StorePlatform;
  productId: string;
  /** iOS: JWS StoreKit 2 ou recibo base64 */
  receipt?: string;
  /** Android: purchase token da Play Billing Library */
  purchaseToken?: string;
}

export interface VerifyPurchaseResult {
  valid: boolean;
  subscriptionId?: string;
  error?: string;
}

/** True apenas fora de produção e com flag explícita. */
export function sandboxTrustEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return (
    process.env.APPLE_SANDBOX === '1' || process.env.STORE_BILLING_SANDBOX_TRUST === '1'
  );
}

function useAppleSandboxApi(): boolean {
  return process.env.APPLE_SANDBOX === '1' && process.env.NODE_ENV !== 'production';
}

async function verifyAppleReceipt(receipt: string, sandbox: boolean): Promise<VerifyPurchaseResult> {
  const secret = process.env.APPLE_APP_SHARED_SECRET?.trim();
  if (!secret) {
    return { valid: false, error: 'APPLE_APP_SHARED_SECRET não configurado no servidor.' };
  }

  const url = sandbox ? APPLE_SANDBOX_URL : APPLE_PRODUCTION;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      'receipt-data': receipt,
      password: secret,
      'exclude-old-transactions': true,
    }),
  });

  if (!res.ok) {
    return { valid: false, error: `Apple verifyReceipt HTTP ${res.status}` };
  }

  const data = (await res.json()) as {
    status: number;
    latest_receipt_info?: Array<{
      product_id?: string;
      expires_date_ms?: string;
      original_transaction_id?: string;
    }>;
  };

  // 21007 = recibo sandbox, reenviar para sandbox
  if (data.status === 21007 && !sandbox) {
    return verifyAppleReceipt(receipt, true);
  }

  if (data.status !== 0) {
    return { valid: false, error: `Recibo Apple inválido (status ${data.status})` };
  }

  const latest = data.latest_receipt_info?.[0];
  if (latest?.expires_date_ms) {
    const expires = Number(latest.expires_date_ms);
    if (expires < Date.now()) {
      return { valid: false, error: 'Assinatura Apple expirada.' };
    }
  }

  const subId = latest?.original_transaction_id || latest?.product_id || 'apple-subscription';
  return { valid: true, subscriptionId: subId };
}

async function getGoogleAccessToken(): Promise<string | null> {
  const jsonPath = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON?.trim();
  if (!jsonPath) return null;

  let sa: { client_email?: string; private_key?: string };
  try {
    const raw = await fs.readFile(jsonPath, 'utf8');
    sa = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!sa.client_email || !sa.private_key) return null;

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  ).toString('base64url');

  const signInput = `${header}.${claim}`;
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(signInput)
    .sign(sa.private_key)
    .toString('base64url');

  const jwt = `${signInput}.${signature}`;
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) return null;
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  return tokenData.access_token ?? null;
}

async function verifyGooglePurchase(
  productId: string,
  purchaseToken: string
): Promise<VerifyPurchaseResult> {
  const packageName = process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim();
  if (!packageName) {
    return { valid: false, error: 'GOOGLE_PLAY_PACKAGE_NAME não configurado.' };
  }

  const accessToken = await getGoogleAccessToken();
  if (!accessToken) {
    return { valid: false, error: 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON inválido ou ausente.' };
  }

  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${packageName}/purchases/subscriptions/${productId}/tokens/${encodeURIComponent(purchaseToken)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    return { valid: false, error: `Google Play API HTTP ${res.status}` };
  }

  const data = (await res.json()) as {
    paymentState?: number;
    expiryTimeMillis?: string;
    orderId?: string;
  };

  if (data.paymentState !== 1 && data.paymentState !== 2) {
    return { valid: false, error: 'Pagamento Google Play não confirmado.' };
  }

  if (data.expiryTimeMillis && Number(data.expiryTimeMillis) < Date.now()) {
    return { valid: false, error: 'Assinatura Google Play expirada.' };
  }

  return {
    valid: true,
    subscriptionId: data.orderId || purchaseToken.slice(0, 64),
  };
}

function isStoreKit2TransactionId(value: string): boolean {
  return /^\d+$/.test(value);
}

function looksLikeBase64Receipt(value: string): boolean {
  return value.length > 80 && /^[A-Za-z0-9+/=]+$/.test(value);
}

export function isAppleJws(value: string): boolean {
  const parts = value.split('.');
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

function decodeAppleJwsPayload(jws: string): Record<string, unknown> | null {
  const parts = jws.split('.');
  if (parts.length < 2) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Verifica assinatura JWS StoreKit 2 com a cadeia x5c do header (Apple). */
export function verifyAppleJwsCryptographically(
  jws: string,
  expectedProductId: string
): VerifyPurchaseResult {
  const parts = jws.split('.');
  if (parts.length !== 3) {
    return { valid: false, error: 'Recibo Apple (JWS) inválido.' };
  }

  let header: { alg?: string; x5c?: string[] };
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg?: string;
      x5c?: string[];
    };
  } catch {
    return { valid: false, error: 'Cabeçalho JWS Apple inválido.' };
  }

  if (header.alg !== 'ES256' || !header.x5c?.[0]) {
    return { valid: false, error: 'JWS Apple sem certificado x5c (ES256) — rejeitado.' };
  }

  try {
    const leafDer = Buffer.from(header.x5c[0], 'base64');
    const leafPem = `-----BEGIN CERTIFICATE-----\n${leafDer.toString('base64').match(/.{1,64}/g)?.join('\n')}\n-----END CERTIFICATE-----`;
    const key = crypto.createPublicKey(leafPem);
    const ok = crypto.verify(
      null,
      Buffer.from(`${parts[0]}.${parts[1]}`),
      key,
      Buffer.from(parts[2], 'base64url')
    );
    if (!ok) {
      return { valid: false, error: 'Assinatura JWS Apple inválida.' };
    }

    // Cadeia: cada certificado deve assinar o anterior (quando houver intermediários)
    for (let i = 0; i < header.x5c.length - 1; i++) {
      const childPem = derToPem(Buffer.from(header.x5c[i], 'base64'));
      const parentPem = derToPem(Buffer.from(header.x5c[i + 1], 'base64'));
      const child = new crypto.X509Certificate(childPem);
      const parent = new crypto.X509Certificate(parentPem);
      if (!child.verify(parent.publicKey)) {
        return { valid: false, error: 'Cadeia de certificados Apple inválida.' };
      }
    }

    const leaf = new crypto.X509Certificate(leafPem);
    const subject = leaf.subject;
    const issuer = leaf.issuer;
    if (!/Apple/i.test(issuer) && !/Apple/i.test(subject)) {
      return { valid: false, error: 'Certificado JWS não parece emitido pela Apple.' };
    }
  } catch (err) {
    console.error('[Store] Falha ao verificar JWS Apple:', err);
    return { valid: false, error: 'Falha na verificação criptográfica do JWS Apple.' };
  }

  const payload = decodeAppleJwsPayload(jws);
  if (!payload) {
    return { valid: false, error: 'Payload JWS Apple inválido.' };
  }

  const bundleId = process.env.APPLE_BUNDLE_ID?.trim() || 'com.mygymcode.app';
  const productId = typeof payload.productId === 'string' ? payload.productId : '';
  const payloadBundle =
    typeof payload.bundleId === 'string'
      ? payload.bundleId
      : typeof payload.appBundleId === 'string'
        ? payload.appBundleId
        : '';

  if (productId && productId !== expectedProductId) {
    return { valid: false, error: 'Produto de assinatura não reconhecido.' };
  }

  if (payloadBundle && payloadBundle !== bundleId) {
    return { valid: false, error: 'Bundle ID do recibo Apple não confere.' };
  }

  const expiresMs =
    typeof payload.expiresDate === 'number'
      ? payload.expiresDate
      : typeof payload.expiresDate === 'string'
        ? Number(payload.expiresDate)
        : null;
  if (expiresMs && expiresMs < Date.now()) {
    return { valid: false, error: 'Assinatura Apple expirada.' };
  }

  const subscriptionId = String(
    payload.originalTransactionId ?? payload.transactionId ?? 'apple-jws-subscription'
  );

  return { valid: true, subscriptionId };
}

function derToPem(der: Buffer): string {
  const b64 = der.toString('base64').match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----`;
}

async function loadApplePrivateKey(): Promise<string | null> {
  const inline = process.env.APPLE_PRIVATE_KEY?.trim();
  if (inline) {
    return inline.replace(/\\n/g, '\n');
  }
  const keyPath = process.env.APPLE_PRIVATE_KEY_PATH?.trim();
  if (!keyPath) return null;
  try {
    return await fs.readFile(keyPath, 'utf8');
  } catch {
    return null;
  }
}

/** JWT para App Store Server API (ES256). */
async function createAppleApiToken(): Promise<string | null> {
  const issuerId = process.env.APPLE_ISSUER_ID?.trim();
  const keyId = process.env.APPLE_KEY_ID?.trim();
  const privateKey = await loadApplePrivateKey();
  const bundleId = process.env.APPLE_BUNDLE_ID?.trim() || 'com.mygymcode.app';
  if (!issuerId || !keyId || !privateKey) return null;

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' })).toString(
    'base64url'
  );
  const payload = Buffer.from(
    JSON.stringify({
      iss: issuerId,
      iat: now,
      exp: now + 3500,
      aud: 'appstoreconnect-v1',
      bid: bundleId,
    })
  ).toString('base64url');

  const signInput = `${header}.${payload}`;
  try {
    const key = crypto.createPrivateKey(privateKey);
    const sig = crypto.sign('sha256', Buffer.from(signInput), {
      key,
      dsaEncoding: 'ieee-p1363',
    });
    return `${signInput}.${sig.toString('base64url')}`;
  } catch (err) {
    console.error('[Store] Falha ao assinar JWT App Store Server API:', err);
    return null;
  }
}

async function verifyAppleTransactionViaApi(transactionId: string): Promise<VerifyPurchaseResult> {
  const token = await createAppleApiToken();
  if (!token) {
    return {
      valid: false,
      error:
        'App Store Server API não configurada (APPLE_ISSUER_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY).',
    };
  }

  const bases = useAppleSandboxApi()
    ? [APPLE_API_SANDBOX, APPLE_API_PRODUCTION]
    : [APPLE_API_PRODUCTION, APPLE_API_SANDBOX];

  for (const base of bases) {
    const url = `${base}/inApps/v1/transactions/${encodeURIComponent(transactionId)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 404) continue;
    if (!res.ok) {
      return { valid: false, error: `App Store Server API HTTP ${res.status}` };
    }
    const data = (await res.json()) as { signedTransactionInfo?: string };
    if (!data.signedTransactionInfo) {
      return { valid: false, error: 'Resposta App Store sem signedTransactionInfo.' };
    }
    return verifyAppleJwsCryptographically(
      data.signedTransactionInfo,
      process.env.SUBSCRIPTION_PRODUCT_ID?.trim() || 'gymcode_pro_monthly'
    );
  }

  return { valid: false, error: 'Transação Apple não encontrada na App Store Server API.' };
}

export async function verifyStorePurchase(input: VerifyPurchaseInput): Promise<VerifyPurchaseResult> {
  const expectedProduct = process.env.SUBSCRIPTION_PRODUCT_ID?.trim();
  if (expectedProduct && input.productId !== expectedProduct) {
    return { valid: false, error: 'Produto de assinatura não reconhecido.' };
  }

  if (input.platform === 'ios') {
    const token = input.receipt?.trim();
    if (!token) {
      return { valid: false, error: 'Recibo Apple (receipt) obrigatório.' };
    }

    if (isAppleJws(token)) {
      const cryptoResult = verifyAppleJwsCryptographically(token, input.productId);
      if (cryptoResult.valid) return cryptoResult;

      // Fallback: se a assinatura local falhar mas a API estiver configurada, consulta a Apple
      const payload = decodeAppleJwsPayload(token);
      const txId = payload
        ? String(payload.transactionId ?? payload.originalTransactionId ?? '')
        : '';
      if (txId && isStoreKit2TransactionId(txId)) {
        return verifyAppleTransactionViaApi(txId);
      }
      return cryptoResult;
    }

    if (isStoreKit2TransactionId(token)) {
      if (sandboxTrustEnabled()) {
        console.warn(
          `[Store] iOS sandbox (dev): transação StoreKit aceita para testes (${token.slice(0, 12)}…)`
        );
        return { valid: true, subscriptionId: token };
      }
      return verifyAppleTransactionViaApi(token);
    }

    if (looksLikeBase64Receipt(token)) {
      const secret = process.env.APPLE_APP_SHARED_SECRET?.trim();
      if (!secret) {
        if (sandboxTrustEnabled()) {
          return { valid: true, subscriptionId: 'apple-sandbox-receipt' };
        }
        return { valid: false, error: 'APPLE_APP_SHARED_SECRET não configurado no servidor.' };
      }
      return verifyAppleReceipt(token, useAppleSandboxApi());
    }

    if (sandboxTrustEnabled()) {
      return { valid: true, subscriptionId: token };
    }
    return { valid: false, error: 'Formato de recibo Apple não reconhecido.' };
  }

  if (!input.purchaseToken?.trim()) {
    return { valid: false, error: 'Token de compra Google (purchaseToken) obrigatório.' };
  }
  return verifyGooglePurchase(input.productId, input.purchaseToken.trim());
}

export function getStoreManageUrls() {
  const packageName = process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim() || 'com.mygymcode.app';
  return {
    ios: 'https://apps.apple.com/account/subscriptions',
    android: `https://play.google.com/store/account/subscriptions?package=${encodeURIComponent(packageName)}`,
    appStoreListing:
      process.env.APP_STORE_URL?.trim() || process.env.VITE_APP_STORE_URL?.trim() || '',
    playStoreListing:
      process.env.PLAY_STORE_URL?.trim() || process.env.VITE_PLAY_STORE_URL?.trim() || '',
  };
}
