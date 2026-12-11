/**
 * Stripe ecosystem client against a loopback Stripe API server.
 *
 * Verifies direct REST calls (no SDK dependency): PaymentIntent creation
 * with idempotency header, refunds, and account health probe.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerStripe } from '../../../../../src/domain/ecosystem/infrastructure/connectors/stripe-payment/stripe-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

const requests: Array<{ method: string; url: string; authorization: string | undefined; idempotencyKey: string | string[] | undefined; body: string }> = [];
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['STRIPE_SECRET_KEY'] as const;
const savedEnv = new Map<string, string | undefined>();

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerStripe(ctx);
  return handlers;
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const url = req.url ?? '';
      requests.push({
        method: req.method ?? '',
        url,
        authorization: req.headers.authorization,
        idempotencyKey: req.headers['idempotency-key'],
        body: Buffer.concat(chunks).toString('utf8'),
      });
      const send = (payload: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (req.method === 'POST' && url === '/v1/payment_intents') {
        send({ id: 'pi_eco_1', client_secret: 'pi_eco_1_secret_x', status: 'succeeded', amount: 5990, currency: 'brl' });
      } else if (req.method === 'POST' && url === '/v1/refunds') {
        send({ id: 're_eco_1', status: 'succeeded', amount: 5990 });
      } else if (req.method === 'GET' && url === '/v1/account') {
        send({ id: 'acct_1' });
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'not found' } }));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  requests.length = 0;
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  process.env.STRIPE_SECRET_KEY = 'sk_test_eco_1';
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe('Stripe ecosystem wire flow', () => {
  it('creates payment intents and refunds through the REST API', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const payResult = await handlers.get('payment')!({
      payload: { amount: 5990, currency: 'brl', paymentMethodId: 'pm_card_visa', idempotencyKey: 'idem-eco-1' },
      metadata: { id: 'act-stripe-eco-pay' },
    });
    expect(payResult.success).toBe(true);
    expect(payResult.data.paymentIntentId).toBe('pi_eco_1');
    expect(payResult.data.status).toBe('succeeded');

    const payRequest = requests.find((r) => r.url === '/v1/payment_intents');
    expect(payRequest?.authorization).toBe(`Basic ${Buffer.from('sk_test_eco_1:').toString('base64')}`);
    expect(payRequest?.idempotencyKey).toBe('idem-eco-1');
    expect(payRequest?.body).toContain('amount=5990');
    expect(payRequest?.body).toContain('confirm=true');

    const refundResult = await handlers.get('refund')!({
      payload: { paymentIntentId: 'pi_eco_1' },
      metadata: { id: 'act-stripe-eco-ref' },
    });
    expect(refundResult.success).toBe(true);
    expect(refundResult.data.refundId).toBe('re_eco_1');
  });

  it('probes health via /v1/account', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.url === '/v1/account')).toBe(true);
  });
});
