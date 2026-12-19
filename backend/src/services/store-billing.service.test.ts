import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  sandboxTrustEnabled,
  verifyStorePurchase,
} from './store-billing.service';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('sandboxTrustEnabled', () => {
  it('nunca habilita confiança em NODE_ENV=production mesmo com flags', () => {
    process.env.NODE_ENV = 'production';
    process.env.APPLE_SANDBOX = '1';
    process.env.STORE_BILLING_SANDBOX_TRUST = '1';
    assert.equal(sandboxTrustEnabled(), false);
  });

  it('habilita em desenvolvimento com APPLE_SANDBOX=1', () => {
    process.env.NODE_ENV = 'development';
    process.env.APPLE_SANDBOX = '1';
    delete process.env.STORE_BILLING_SANDBOX_TRUST;
    assert.equal(sandboxTrustEnabled(), true);
  });

  it('desliga por padrão em desenvolvimento', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.APPLE_SANDBOX;
    delete process.env.STORE_BILLING_SANDBOX_TRUST;
    assert.equal(sandboxTrustEnabled(), false);
  });
});

describe('verifyStorePurchase — produção sem bypass', () => {
  it('rejeita transaction id numérico em produção sem App Store Server API', async () => {
    process.env.NODE_ENV = 'production';
    process.env.APPLE_SANDBOX = '1';
    process.env.STORE_BILLING_SANDBOX_TRUST = '1';
    delete process.env.APPLE_ISSUER_ID;
    delete process.env.APPLE_KEY_ID;
    delete process.env.APPLE_PRIVATE_KEY;
    delete process.env.APPLE_PRIVATE_KEY_PATH;

    const result = await verifyStorePurchase({
      platform: 'ios',
      productId: 'gymcode_pro_monthly',
      receipt: '123456789012345',
    });

    assert.equal(result.valid, false);
    assert.match(result.error || '', /App Store Server API|não configurada/i);
  });

  it('aceita transaction id em sandbox de desenvolvimento com confiança explícita', async () => {
    process.env.NODE_ENV = 'development';
    process.env.APPLE_SANDBOX = '1';

    const result = await verifyStorePurchase({
      platform: 'ios',
      productId: 'gymcode_pro_monthly',
      receipt: '123456789012345',
    });

    assert.equal(result.valid, true);
    assert.equal(result.subscriptionId, '123456789012345');
  });

  it('rejeita JWS sem x5c válido (não decodifica e aceita às cegas)', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.APPLE_SANDBOX;
    delete process.env.STORE_BILLING_SANDBOX_TRUST;

    // JWT fake de 3 partes sem certificado
    const header = Buffer.from(JSON.stringify({ alg: 'ES256' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        productId: 'gymcode_pro_monthly',
        bundleId: 'com.mygymcode.app',
        transactionId: '999',
      })
    ).toString('base64url');
    const fakeJws = `${header}.${payload}.fakesig`;

    const result = await verifyStorePurchase({
      platform: 'ios',
      productId: 'gymcode_pro_monthly',
      receipt: fakeJws,
    });

    assert.equal(result.valid, false);
  });
});
