/**
 * MercadoPago client against a loopback API server.
 *
 * Verifies real wire calls: payment creation with idempotency key, refunds,
 * preferences, and the /users/me health probe — all with script-issued IDs.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerMercadoPago } from '../../../../../src/domain/ecosystem/infrastructure/connectors/mercadopago-payment/mercadopago-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

const requests: Array<{ method: string; url: string; authorization: string | undefined; idempotencyKey: string | string[] | undefined; body: string }> = [];
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['MERCADOPAGO_ACCESS_TOKEN'] as const;
const savedEnv = new Map<string, string | undefined>();

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerMercadoPago(ctx);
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
        idempotencyKey: req.headers['x-idempotency-key'],
        body: Buffer.concat(chunks).toString('utf8'),
      });
      const send = (payload: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (req.method === 'POST' && url === '/v1/payments') {
        send({ id: 12345, status: 'approved' });
      } else if (req.method === 'POST' && url === '/v1/payments/12345/refunds') {
        send({ id: 999, status: 'refunded' });
      } else if (req.method === 'POST' && url === '/checkout/preferences') {
        send({ id: 'pref-1', init_point: 'https://mp.example/checkout/pref-1' });
      } else if (req.method === 'GET' && url === '/users/me') {
        send({ id: 777, nickname: 'LOJATESTE' });
      } else {
        res.writeHead(404);
        res.end(JSON.stringify({ message: 'not found' }));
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
  process.env.MERCADOPAGO_ACCESS_TOKEN = 'APP_USR-test-token-1';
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

describe('MercadoPago wire flow', () => {
  it('creates payments, refunds, and preferences through the API', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const payResult = await handlers.get('payment')!({
      payload: { amount: 59.9, currency: 'BRL', paymentMethodId: 'pix', description: 'Order 21', payer: { email: 'buyer@example.com' } },
      metadata: { id: 'act-mp-pay' },
    });
    expect(payResult.success).toBe(true);
    expect(payResult.data.id).toBe(12345);
    expect(payResult.data.status).toBe('approved');

    const payRequest = requests.find((r) => r.url === '/v1/payments');
    expect(payRequest?.authorization).toBe('Bearer APP_USR-test-token-1');
    expect(typeof payRequest?.idempotencyKey).toBe('string');
    expect(JSON.parse(payRequest!.body).transaction_amount).toBe(59.9);

    const refundResult = await handlers.get('refund')!({
      payload: { paymentId: 12345 },
      metadata: { id: 'act-mp-refund' },
    });
    expect(refundResult.success).toBe(true);
    expect(refundResult.data.id).toBe(999);

    const preferenceResult = await handlers.get('create_preference')!({
      payload: { items: [{ title: 'Box', quantity: 1, unit_price: 59.9, currency_id: 'BRL' }] },
      metadata: { id: 'act-mp-pref' },
    });
    expect(preferenceResult.success).toBe(true);
    expect(preferenceResult.data.id).toBe('pref-1');
    expect(preferenceResult.data.init_point).toContain('mp.example');
  });

  it('probes health via /users/me', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.url === '/users/me')).toBe(true);
  });
});
