/**
 * Pix ecosystem client against a loopback PSP server.
 *
 * Verifies OAuth token exchange, charge creation with PSP-issued QR code,
 * refund via the PSP endpoint, and health via token probe.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerPix } from '../../../../../src/domain/ecosystem/infrastructure/connectors/pix-payment/pix-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

const requests: Array<{ method: string; url: string; authorization: string | undefined; body: string }> = [];
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['PIX_API_KEY', 'PIX_KEY', 'PIX_CLIENT_ID', 'PIX_CLIENT_SECRET'] as const;
const savedEnv = new Map<string, string | undefined>();

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerPix(ctx);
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
        body: Buffer.concat(chunks).toString('utf8'),
      });
      const send = (payload: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (url === '/oauth/token') {
        send({ access_token: 'pix-eco-tok', expires_in: 3600 });
      } else if (req.method === 'POST' && url.endsWith('/refund')) {
        send({ refundId: 'pix-eco-refund-1', status: 'EM_DEVOLUCAO' });
      } else if (req.method === 'POST' && url.startsWith('/v2/cob/')) {
        send({ txid: url.split('/').pop(), status: 'ATIVA', qrcode: 'pix-eco-qr-rc' });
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
  process.env.PIX_API_KEY = 'loja@example.com';
  process.env.PIX_CLIENT_ID = 'pix-client-1';
  process.env.PIX_CLIENT_SECRET = 'pix-secret-1';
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

describe('Pix ecosystem wire flow', () => {
  it('creates charges at the PSP and refunds through it', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const payResult = await handlers.get('payment')!({
      payload: { intentId: 'intent-pix-eco-1', amount: 77.9, currency: 'BRL', merchant: 'Loja Exemplo', description: 'Order 5' },
      metadata: { id: 'act-pix-eco-pay' },
    });
    expect(payResult.success).toBe(true);
    expect(payResult.data.emvQrCode).toBe('pix-eco-qr-rc');
    expect(String(payResult.data.txid)).toMatch(/^ZAV[A-Z0-9]{25}$/);

    const chargeRequest = requests.find((r) => r.method === 'POST' && r.url.startsWith('/v2/cob/'));
    expect(chargeRequest?.authorization).toBe('Bearer pix-eco-tok');
    const chargeBody = JSON.parse(chargeRequest!.body);
    expect(chargeBody.valor.original).toBe('77.90');
    expect(chargeBody.chave).toBe('loja@example.com');

    const refundResult = await handlers.get('refund')!({
      payload: { txid: payResult.data.txid },
      metadata: { id: 'act-pix-eco-ref' },
    });
    expect(refundResult.success).toBe(true);
    expect(refundResult.data.refundId).toBe('pix-eco-refund-1');
    expect(refundResult.data.status).toBe('refunded');
  });

  it('probes health with a real token exchange', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.url === '/oauth/token')).toBe(true);
  });
});
