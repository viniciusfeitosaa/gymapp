import crypto from 'crypto';
import { Request, Response } from 'express';
import { prisma } from '../config/database';
import { AuthRequest } from '../middlewares/auth.middleware';
import { getStoreManageUrls, verifyStorePurchase } from '../services/store-billing.service';

const ASAAS_BASE_URL = process.env.ASAAS_BASE_URL || 'https://api.asaas.com';
const ASAAS_CHECKOUT_BASE = process.env.ASAAS_CHECKOUT_BASE || 'https://www.asaas.com';
const PRO_PLAN_VALUE = 29.9;
const UNLIMITED_STUDENTS = 999;
const FREE_PLAN_STUDENTS = 2;

/** Eventos Asaas já processados (idempotência em memória + chave no log). */
const processedAsaasEvents = new Set<string>();
const MAX_PROCESSED_EVENTS = 5000;

function getAsaasHeaders(): Record<string, string> {
  let apiKey = process.env.ASAAS_API_KEY || '';
  apiKey = apiKey.replace(/^["']|["']$/g, '').trim();
  if (!apiKey) throw new Error('ASAAS_API_KEY não configurada');
  return {
    'Content-Type': 'application/json',
    'User-Agent': 'GymCode/1.0 (Node.js; production)',
    access_token: apiKey,
  };
}

function formatCpfToDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 11);
}

function formatPhoneToDigits(phone: string | null): string {
  if (!phone) return '';
  return String(phone).replace(/\D/g, '').slice(-11);
}

/** Valida token do webhook Asaas (header ou query). */
export function isValidAsaasWebhookToken(req: Request): boolean {
  const expected = (process.env.ASAAS_WEBHOOK_TOKEN || '').trim();
  if (!expected) {
    // Em produção exige token; em dev sem token configurado, rejeita também por segurança
    return false;
  }
  const headerToken =
    (req.headers['asaas-access-token'] as string | undefined) ||
    (req.headers['x-asaas-token'] as string | undefined) ||
    (req.headers['authorization'] as string | undefined)?.replace(/^Bearer\s+/i, '');
  const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
  const provided = (headerToken || queryToken || '').trim();
  if (!provided || provided.length !== expected.length) return false;
  try {
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/** Exposto para testes de idempotência. Retorna false se já processado. */
export function rememberAsaasEvent(eventKey: string): boolean {
  if (processedAsaasEvents.has(eventKey)) return false;
  processedAsaasEvents.add(eventKey);
  if (processedAsaasEvents.size > MAX_PROCESSED_EVENTS) {
    const first = processedAsaasEvents.values().next().value;
    if (first) processedAsaasEvents.delete(first);
  }
  return true;
}

/** Exposto para testes. */
export function _resetAsaasIdempotencyForTests() {
  processedAsaasEvents.clear();
}

export class SubscriptionController {
  /** Checkout web Asaas (Plano Pro R$ 29,90/mês) — só navegador; apps nativos usam lojas. */
  async createCheckout(req: AuthRequest, res: Response) {
    try {
      const personalId = req.userId!;
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

      const rawKey = process.env.ASAAS_API_KEY || '';
      if (!rawKey.trim()) {
        return res.status(503).json({
          error: 'Checkout web (Asaas) não configurado. Contate o suporte.',
          code: 'ASAAS_NOT_CONFIGURED',
        });
      }

      const personal = await prisma.personalTrainer.findUnique({
        where: { id: personalId },
        select: {
          name: true,
          email: true,
          phone: true,
          taxId: true,
          address: true,
          addressNumber: true,
          complement: true,
          province: true,
          postalCode: true,
        },
      });
      if (!personal) {
        return res.status(404).json({ error: 'Personal não encontrado' });
      }

      const rawCpf = formatCpfToDigits(personal.taxId ?? '');
      if (rawCpf.length < 11) {
        return res.status(400).json({
          error: 'Para assinar o plano Pro, cadastre seu CPF nas informações da conta abaixo.',
          code: 'CPF_REQUIRED',
        });
      }

      const successUrl = `${frontendUrl}/personal/perfil?subscription=success`;
      const cancelUrl = `${frontendUrl}/personal/perfil`;
      const expiredUrl = `${frontendUrl}/personal/perfil`;
      const headers = getAsaasHeaders();

      const nextDue = new Date();
      const nextDueStr = nextDue.toISOString().slice(0, 10);
      const nextDueFull = `${nextDueStr}T12:00:00`;

      const checkoutBody = {
        billingTypes: ['CREDIT_CARD'],
        chargeTypes: ['RECURRENT'],
        minutesToExpire: 100,
        externalReference: personalId,
        callback: { successUrl, cancelUrl, expiredUrl },
        customerData: {
          name: personal.name,
          cpfCnpj: rawCpf,
          email: personal.email,
          phone: formatPhoneToDigits(personal.phone) || '11999999999',
          address: personal.address?.trim() || 'A definir',
          addressNumber: personal.addressNumber?.trim() || 'S/N',
          complement: personal.complement?.trim() || undefined,
          province: personal.province?.trim() || 'Centro',
          postalCode: (personal.postalCode?.replace(/\D/g, '') || '01310100').slice(0, 8),
        },
        subscription: {
          cycle: 'MONTHLY',
          nextDueDate: nextDueFull,
          externalReference: personalId,
        },
        items: [
          {
            name: 'Plano Pro',
            description: 'Plano Pro - My Gym Code (alunos ilimitados)',
            quantity: 1,
            value: PRO_PLAN_VALUE,
            imageBase64:
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
          },
        ],
      };

      const checkoutRes = await fetch(`${ASAAS_BASE_URL}/v3/checkouts`, {
        method: 'POST',
        headers,
        body: JSON.stringify(checkoutBody),
      });

      const checkoutData = (await checkoutRes.json().catch(() => ({}))) as {
        id?: string;
        errors?: { description: string; code?: string }[];
      };

      if (!checkoutRes.ok) {
        const msg =
          checkoutData?.errors?.[0]?.description || 'Erro ao gerar link de pagamento. Tente novamente.';
        console.error('[Asaas] create checkout falhou:', checkoutRes.status, JSON.stringify(checkoutData));
        return res.status(502).json({ error: msg, details: checkoutData?.errors });
      }

      const checkoutId = checkoutData?.id;
      if (!checkoutId || typeof checkoutId !== 'string') {
        console.error('Asaas checkout response sem id:', checkoutData);
        return res.status(502).json({ error: 'Resposta inválida do gateway de pagamento.' });
      }

      const url = `${ASAAS_CHECKOUT_BASE}/checkoutSession/show?id=${checkoutId}`;
      res.json({ url });
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      console.error('[Asaas] Create checkout error:', err.message, err.stack);
      res.status(500).json({ error: 'Erro ao criar checkout. Tente novamente ou contate o suporte.' });
    }
  }

  /**
   * Webhook Asaas — exige ASAAS_WEBHOOK_TOKEN.
   * PAYMENT_CONFIRMED / PAYMENT_RECEIVED ativam Pro; inadimplência/cancelamento rebaixam.
   */
  async webhookAsaas(req: AuthRequest, res: Response) {
    try {
      if (!isValidAsaasWebhookToken(req)) {
        console.warn('[Webhook Asaas] token inválido ou ausente');
        return res.status(401).json({ error: 'Unauthorized' });
      }

      let rawBody = req.body;
      if (req.body?.payload != null) {
        try {
          rawBody =
            typeof req.body.payload === 'string' ? JSON.parse(req.body.payload) : req.body.payload;
        } catch {
          rawBody = req.body;
        }
      }

      const event = rawBody?.event as string | undefined;
      const payment = rawBody?.payment as
        | { id?: string; subscription?: string | { id?: string }; externalReference?: string }
        | undefined;
      const subscription = rawBody?.subscription as
        | { id?: string; externalReference?: string }
        | undefined;

      console.log(
        '[Webhook Asaas] Evento:',
        event,
        '| payment.id:',
        payment?.id,
        '| payment.externalReference:',
        payment?.externalReference ?? '(vazio)'
      );

      const eventsWeHandle = [
        'PAYMENT_CONFIRMED',
        'PAYMENT_RECEIVED',
        'PAYMENT_OVERDUE',
        'SUBSCRIPTION_INACTIVATED',
        'SUBSCRIPTION_DELETED',
      ];
      if (!event || !eventsWeHandle.includes(event)) {
        return res.status(200).json({ received: true });
      }

      const eventKey = `${event}:${payment?.id || subscription?.id || 'no-id'}:${
        payment?.externalReference || subscription?.externalReference || ''
      }`;
      if (!rememberAsaasEvent(eventKey)) {
        console.log('[Webhook Asaas] evento duplicado ignorado:', eventKey);
        return res.status(200).json({ received: true, duplicate: true });
      }

      const personalId = await this.resolvePersonalIdFromWebhook(payment, subscription);
      if (!personalId) {
        console.warn('[Webhook Asaas] personalId não encontrado — event:', event);
        return res.status(200).json({ received: true });
      }

      const isPaymentOk = event === 'PAYMENT_CONFIRMED' || event === 'PAYMENT_RECEIVED';
      if (isPaymentOk) {
        const subscriptionId =
          payment?.subscription && typeof payment.subscription === 'string'
            ? payment.subscription
            : null;
        await prisma.personalTrainer.update({
          where: { id: personalId },
          data: {
            maxStudentsAllowed: UNLIMITED_STUDENTS,
            ...(subscriptionId && { asaasSubscriptionId: subscriptionId }),
          },
        });
        console.log(`[Webhook Asaas] Plano Pro ativado para personal ${personalId} (${event})`);
      } else {
        await prisma.personalTrainer.update({
          where: { id: personalId },
          data: { maxStudentsAllowed: FREE_PLAN_STUDENTS, asaasSubscriptionId: null },
        });
        console.log(
          `[Webhook Asaas] Plano rebaixado para gratuito — personal ${personalId} (${event})`
        );
      }

      res.status(200).json({ received: true });
    } catch (error) {
      console.error('Webhook Asaas error:', error);
      res.status(500).json({ error: 'Webhook error' });
    }
  }

  private async resolvePersonalIdFromWebhook(
    payment:
      | { id?: string; subscription?: string | { id?: string }; externalReference?: string }
      | undefined,
    subscription: { id?: string; externalReference?: string } | undefined
  ): Promise<string | undefined> {
    if (payment?.externalReference) return payment.externalReference;
    if (subscription?.externalReference) return subscription.externalReference;

    let subId: string | undefined =
      typeof payment?.subscription === 'string'
        ? payment.subscription
        : payment?.subscription?.id ?? subscription?.id;

    if (!subId && payment?.id) {
      try {
        const headers = getAsaasHeaders();
        const payRes = await fetch(`${ASAAS_BASE_URL}/v3/payments/${payment.id}`, {
          method: 'GET',
          headers,
        });
        if (payRes.ok) {
          const payData = (await payRes.json().catch(() => ({}))) as { subscription?: string };
          subId = payData?.subscription;
        }
      } catch {
        // ignora
      }
    }

    if (!subId) return undefined;

    const byAsaas = await prisma.personalTrainer.findFirst({
      where: { asaasSubscriptionId: subId },
      select: { id: true },
    });
    if (byAsaas) return byAsaas.id;

    try {
      const headers = getAsaasHeaders();
      const subRes = await fetch(`${ASAAS_BASE_URL}/v3/subscriptions/${subId}`, {
        method: 'GET',
        headers,
      });
      if (!subRes.ok) return undefined;
      const subData = (await subRes.json().catch(() => ({}))) as { externalReference?: string };
      return subData?.externalReference ?? undefined;
    } catch {
      return undefined;
    }
  }

  private async getPersonalSubscription(personalId: string) {
    return prisma.personalTrainer.findUnique({
      where: { id: personalId },
      select: {
        maxStudentsAllowed: true,
        storeSubscriptionId: true,
        asaasSubscriptionId: true,
      },
    });
  }

  private resolveBillingProvider(personal: {
    maxStudentsAllowed: number;
    storeSubscriptionId: string | null;
    asaasSubscriptionId: string | null;
  }): 'store' | 'asaas' | null {
    if (personal.maxStudentsAllowed <= FREE_PLAN_STUDENTS) return null;
    if (personal.asaasSubscriptionId) return 'asaas';
    if (personal.storeSubscriptionId) return 'store';
    return 'store';
  }

  async getStatus(req: AuthRequest, res: Response) {
    try {
      const personal = await this.getPersonalSubscription(req.userId!);
      if (!personal) {
        return res.status(404).json({ error: 'Personal não encontrado' });
      }

      const isPro = personal.maxStudentsAllowed > FREE_PLAN_STUDENTS;
      res.json({
        isPro,
        maxStudentsAllowed: personal.maxStudentsAllowed,
        billingProvider: this.resolveBillingProvider(personal),
        storeSubscriptionId: personal.storeSubscriptionId,
        asaasSubscriptionId: personal.asaasSubscriptionId,
        manageUrls: getStoreManageUrls(),
        webCheckoutAvailable: Boolean(process.env.ASAAS_API_KEY?.trim()),
      });
    } catch (error) {
      console.error('[Subscription] Status error:', error);
      res.status(500).json({ error: 'Erro ao consultar assinatura.' });
    }
  }

  async syncSubscription(req: AuthRequest, res: Response) {
    try {
      const personalId = req.userId!;
      const personal = await prisma.personalTrainer.findUnique({
        where: { id: personalId },
        select: {
          email: true,
          maxStudentsAllowed: true,
          storeSubscriptionId: true,
          asaasSubscriptionId: true,
        },
      });
      if (!personal) {
        return res.status(404).json({ error: 'Personal não encontrado' });
      }

      if (personal.maxStudentsAllowed > FREE_PLAN_STUDENTS) {
        return res.json({
          activated: true,
          isPro: true,
          maxStudentsAllowed: personal.maxStudentsAllowed,
          billingProvider: this.resolveBillingProvider(personal),
          storeSubscriptionId: personal.storeSubscriptionId,
          asaasSubscriptionId: personal.asaasSubscriptionId,
          manageUrls: getStoreManageUrls(),
        });
      }

      // Tenta sincronizar com Asaas pelo e-mail (retorno do checkout web)
      if (process.env.ASAAS_API_KEY?.trim() && personal.email) {
        try {
          const headers = getAsaasHeaders();
          const email = encodeURIComponent(personal.email.trim());
          const custRes = await fetch(`${ASAAS_BASE_URL}/v3/customers?email=${email}&limit=1`, {
            method: 'GET',
            headers,
          });
          if (custRes.ok) {
            const custData = (await custRes.json().catch(() => ({}))) as {
              data?: { id?: string }[];
            };
            const customerId = custData?.data?.[0]?.id;
            if (customerId) {
              const subRes = await fetch(
                `${ASAAS_BASE_URL}/v3/subscriptions?customer=${encodeURIComponent(customerId)}&status=ACTIVE&limit=1`,
                { method: 'GET', headers }
              );
              if (subRes.ok) {
                const subData = (await subRes.json().catch(() => ({}))) as {
                  data?: { id?: string }[];
                };
                const subscriptionId = subData?.data?.[0]?.id;
                if (subscriptionId) {
                  await prisma.personalTrainer.update({
                    where: { id: personalId },
                    data: {
                      maxStudentsAllowed: UNLIMITED_STUDENTS,
                      asaasSubscriptionId: subscriptionId,
                    },
                  });
                  console.log(`[Subscription] Pro ativado por sync Asaas — personal ${personalId}`);
                  return res.json({
                    activated: true,
                    isPro: true,
                    maxStudentsAllowed: UNLIMITED_STUDENTS,
                    billingProvider: 'asaas',
                    asaasSubscriptionId: subscriptionId,
                    manageUrls: getStoreManageUrls(),
                  });
                }
              }
            }
          }
        } catch (err) {
          console.warn('[Subscription] Sync Asaas falhou (não bloqueante):', err);
        }
      }

      res.json({
        activated: false,
        isPro: false,
        maxStudentsAllowed: personal.maxStudentsAllowed,
        billingProvider: null,
        storeSubscriptionId: personal.storeSubscriptionId,
        asaasSubscriptionId: personal.asaasSubscriptionId,
        manageUrls: getStoreManageUrls(),
      });
    } catch (error) {
      console.error('[Subscription] Sync error:', error);
      res.status(500).json({ error: 'Erro ao consultar assinatura.' });
    }
  }

  async cancelSubscription(req: AuthRequest, res: Response) {
    try {
      const personalId = req.userId!;
      const personal = await prisma.personalTrainer.findUnique({
        where: { id: personalId },
        select: {
          asaasSubscriptionId: true,
          storeSubscriptionId: true,
          maxStudentsAllowed: true,
        },
      });
      if (!personal) {
        return res.status(404).json({ error: 'Personal não encontrado' });
      }
      if (personal.maxStudentsAllowed <= FREE_PLAN_STUDENTS) {
        return res.status(400).json({ error: 'Você não possui assinatura ativa para cancelar.' });
      }

      // Assinatura via loja: orientar App Store / Play
      if (personal.storeSubscriptionId && !personal.asaasSubscriptionId) {
        const manageUrls = getStoreManageUrls();
        return res.json({
          message:
            'Para cancelar, abra as configurações de assinatura da App Store (iPhone) ou Google Play (Android). Você continuará com o Pro até o fim do período já pago.',
          code: 'CANCEL_VIA_STORE',
          manageUrls,
        });
      }

      // Assinatura Asaas: cancela na API
      let subscriptionId: string | null = personal.asaasSubscriptionId;
      if (!subscriptionId && process.env.ASAAS_API_KEY?.trim()) {
        const headers = getAsaasHeaders();
        const listRes = await fetch(
          `${ASAAS_BASE_URL}/v3/subscriptions?externalReference=${encodeURIComponent(personalId)}&status=ACTIVE&limit=1`,
          { method: 'GET', headers }
        );
        if (listRes.ok) {
          const listData = (await listRes.json().catch(() => ({}))) as { data?: { id?: string }[] };
          subscriptionId = listData?.data?.[0]?.id ?? null;
        }
      }

      if (!subscriptionId) {
        const manageUrls = getStoreManageUrls();
        return res.json({
          message:
            'Não encontramos assinatura Asaas. Se você assinou pelo app, cancele na App Store ou Google Play.',
          code: 'CANCEL_VIA_STORE',
          manageUrls,
        });
      }

      const headers = getAsaasHeaders();
      const delRes = await fetch(`${ASAAS_BASE_URL}/v3/subscriptions/${subscriptionId}`, {
        method: 'DELETE',
        headers,
      });
      if (!delRes.ok) {
        const errBody = await delRes.json().catch(() => ({}));
        console.error('[Asaas] Delete subscription failed:', delRes.status, errBody);
        return res
          .status(502)
          .json({ error: 'Não foi possível cancelar na Asaas. Tente novamente ou contate o suporte.' });
      }

      await prisma.personalTrainer.update({
        where: { id: personalId },
        data: { maxStudentsAllowed: FREE_PLAN_STUDENTS, asaasSubscriptionId: null },
      });
      console.log(`[Subscription] Assinatura Asaas cancelada pelo personal ${personalId}`);
      res.json({ success: true, maxStudentsAllowed: FREE_PLAN_STUDENTS });
    } catch (error) {
      console.error('Cancel subscription error:', error);
      res.status(500).json({ error: 'Erro ao cancelar assinatura.' });
    }
  }

  async verifyPurchase(req: AuthRequest, res: Response) {
    try {
      const personalId = req.userId!;
      const { platform, productId, receipt, purchaseToken } = req.body as {
        platform?: 'ios' | 'android';
        productId?: string;
        receipt?: string;
        purchaseToken?: string;
      };

      if (!platform || !productId) {
        return res.status(400).json({ error: 'platform e productId são obrigatórios.' });
      }

      const result = await verifyStorePurchase({
        platform,
        productId,
        receipt,
        purchaseToken,
      });

      if (!result.valid) {
        return res.status(400).json({ error: result.error || 'Compra inválida.' });
      }

      const storeId =
        platform === 'android' && purchaseToken?.trim()
          ? purchaseToken.trim()
          : result.subscriptionId;

      await this.activatePro(personalId, storeId);

      const personal = await this.getPersonalSubscription(personalId);
      res.json({
        success: true,
        isPro: true,
        maxStudentsAllowed: personal?.maxStudentsAllowed ?? UNLIMITED_STUDENTS,
        storeSubscriptionId: storeId,
      });
    } catch (error) {
      console.error('[Subscription] Verify purchase error:', error);
      res.status(500).json({ error: 'Erro ao verificar compra.' });
    }
  }

  async webhookApple(req: AuthRequest, res: Response) {
    try {
      const { signedPayload } = req.body as { signedPayload?: string };
      if (!signedPayload) {
        return res.status(400).json({ received: false, error: 'signedPayload ausente' });
      }

      const parts = signedPayload.split('.');
      if (parts.length < 2) {
        return res.status(400).json({ received: false, error: 'Payload inválido' });
      }
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        notificationType?: string;
        data?: { signedTransactionInfo?: string };
      };

      const type = payload.notificationType;
      console.log('[Webhook Apple]', type);

      if (type === 'EXPIRED' || type === 'REVOKE' || type === 'DID_FAIL_TO_RENEW') {
        const txParts = payload.data?.signedTransactionInfo?.split('.');
        if (txParts && txParts.length >= 2) {
          const tx = JSON.parse(Buffer.from(txParts[1], 'base64url').toString('utf8')) as {
            originalTransactionId?: string;
            productId?: string;
          };
          const storeId = tx.originalTransactionId || tx.productId;
          if (storeId) {
            const personal = await prisma.personalTrainer.findFirst({
              where: { storeSubscriptionId: storeId },
            });
            if (personal) await this.deactivatePro(personal.id);
          }
        }
      }

      res.json({ received: true });
    } catch (error) {
      console.error('[Webhook Apple] Error:', error);
      res.status(500).json({ received: false });
    }
  }

  async webhookGoogle(req: AuthRequest, res: Response) {
    try {
      const message = (req.body as { message?: { data?: string } })?.message;
      if (!message?.data) {
        return res.status(400).json({ received: false, error: 'message.data ausente' });
      }

      const decoded = JSON.parse(Buffer.from(message.data, 'base64').toString('utf8')) as {
        subscriptionNotification?: {
          notificationType?: number;
          purchaseToken?: string;
        };
      };

      const sub = decoded.subscriptionNotification;
      if (!sub) {
        return res.json({ received: true, ignored: true });
      }

      console.log('[Webhook Google] notificationType', sub.notificationType);

      const shouldDeactivate =
        sub.notificationType === 3 || sub.notificationType === 12 || sub.notificationType === 13;
      if (shouldDeactivate && sub.purchaseToken) {
        const personal = await prisma.personalTrainer.findFirst({
          where: { storeSubscriptionId: sub.purchaseToken },
        });
        if (personal) await this.deactivatePro(personal.id);
      }

      res.json({ received: true });
    } catch (error) {
      console.error('[Webhook Google] Error:', error);
      res.status(500).json({ received: false });
    }
  }

  async activatePro(personalId: string, storeSubscriptionId?: string) {
    await prisma.personalTrainer.update({
      where: { id: personalId },
      data: {
        maxStudentsAllowed: UNLIMITED_STUDENTS,
        ...(storeSubscriptionId && { storeSubscriptionId }),
      },
    });
    console.log(`[Subscription] Plano Pro ativado para personal ${personalId}`);
  }

  async deactivatePro(personalId: string) {
    await prisma.personalTrainer.update({
      where: { id: personalId },
      data: {
        maxStudentsAllowed: FREE_PLAN_STUDENTS,
        storeSubscriptionId: null,
        asaasSubscriptionId: null,
      },
    });
    console.log(
      `[Subscription] Plano rebaixado para gratuito (${FREE_PLAN_STUDENTS} alunos) — personal ${personalId}`
    );
  }
}
