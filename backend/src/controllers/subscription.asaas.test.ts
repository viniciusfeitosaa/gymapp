import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { Request, Response } from 'express';
import {
  SubscriptionController,
  _resetAsaasIdempotencyForTests,
  isValidAsaasWebhookToken,
  rememberAsaasEvent,
} from './subscription.controller';

const ORIGINAL_ENV = { ...process.env };

function mockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

beforeEach(() => {
  _resetAsaasIdempotencyForTests();
  process.env = { ...ORIGINAL_ENV };
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  mock.restoreAll();
});

describe('isValidAsaasWebhookToken', () => {
  it('rejeita quando ASAAS_WEBHOOK_TOKEN não está definido', () => {
    delete process.env.ASAAS_WEBHOOK_TOKEN;
    const req = { headers: { 'asaas-access-token': 'qualquer' }, query: {} } as unknown as Request;
    assert.equal(isValidAsaasWebhookToken(req), false);
  });

  it('rejeita token inválido', () => {
    process.env.ASAAS_WEBHOOK_TOKEN = 'token-secreto-correto';
    const req = {
      headers: { 'asaas-access-token': 'token-errado' },
      query: {},
    } as unknown as Request;
    assert.equal(isValidAsaasWebhookToken(req), false);
  });

  it('aceita token correto no header', () => {
    process.env.ASAAS_WEBHOOK_TOKEN = 'token-secreto-correto';
    const req = {
      headers: { 'asaas-access-token': 'token-secreto-correto' },
      query: {},
    } as unknown as Request;
    assert.equal(isValidAsaasWebhookToken(req), true);
  });

  it('aceita token correto na query', () => {
    process.env.ASAAS_WEBHOOK_TOKEN = 'token-secreto-correto';
    const req = {
      headers: {},
      query: { token: 'token-secreto-correto' },
    } as unknown as Request;
    assert.equal(isValidAsaasWebhookToken(req), true);
  });
});

describe('webhookAsaas', () => {
  it('retorna 401 com token inválido', async () => {
    process.env.ASAAS_WEBHOOK_TOKEN = 'esperado';
    const controller = new SubscriptionController();
    const req = {
      headers: { 'asaas-access-token': 'errado' },
      query: {},
      body: { event: 'PAYMENT_CONFIRMED' },
    } as unknown as Request;
    const res = mockRes();

    await controller.webhookAsaas(req as never, res);

    assert.equal(res.statusCode, 401);
  });

  it('marca eventos como processados (idempotência)', () => {
    const key = 'PAYMENT_CONFIRMED:pay_123:personal-1';
    assert.equal(rememberAsaasEvent(key), true);
    assert.equal(rememberAsaasEvent(key), false);
    assert.equal(rememberAsaasEvent(key), false);
  });

  it('retorna duplicate=true na segunda chamada do webhook', async () => {
    process.env.ASAAS_WEBHOOK_TOKEN = 'ok-token';

    // Pré-marca o evento como já processado (simula 1ª execução bem-sucedida)
    rememberAsaasEvent('PAYMENT_CONFIRMED:pay_123:personal-1');

    const controller = new SubscriptionController();
    const req = {
      headers: { 'asaas-access-token': 'ok-token' },
      query: {},
      body: {
        event: 'PAYMENT_CONFIRMED',
        payment: {
          id: 'pay_123',
          subscription: 'sub_abc',
          externalReference: 'personal-1',
        },
      },
    } as unknown as Request;
    const res = mockRes();

    await controller.webhookAsaas(req as never, res);

    assert.equal(res.statusCode, 200);
    assert.equal((res.body as { duplicate?: boolean }).duplicate, true);
  });
});

describe('createCheckout', () => {
  it('retorna 503 quando ASAAS_API_KEY ausente', async () => {
    delete process.env.ASAAS_API_KEY;
    const controller = new SubscriptionController();
    const req = { userId: 'personal-1' } as never;
    const res = mockRes();

    await controller.createCheckout(req, res);

    assert.equal(res.statusCode, 503);
    assert.equal((res.body as { code?: string }).code, 'ASAAS_NOT_CONFIGURED');
  });
});
