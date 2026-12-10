/**
 * CoDi ecosystem client against a loopback bank server.
 *
 * Verifies real charge submission (folio from the bank), EMV QR payload with
 * a valid CRC16, settlement inquiry, refund, and health probing.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerCodi } from '../../../../../src/domain/ecosystem/infrastructure/connectors/codi-payment/codi-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';
import { crc16Ccitt } from '../../../../../src/domain/ecosystem/infrastructure/connectors/shared/rail-transport.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

const requests: Array<{ method: string; url: string; body: string }> = [];
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['CODI_INSTITUTION_ID', 'CODI_CERTIFICATE', 'CODI_PRIVATE_KEY', 'CODI_CLABE'] as const;
const savedEnv = new Map<string, string | undefined>();

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerCodi(ctx);
  return handlers;
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const url = req.url ?? '';
      requests.push({ method: req.method ?? '', url, body: Buffer.concat(chunks).toString('utf8') });
      const send = (payload: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (req.method === 'POST' && url === '/codi/charge') {
        send({ folio: 'codi-eco-folio-1', status: 'PENDING' });
      } else if (req.method === 'GET' && url.startsWith('/codi/charge/')) {
        send({ folio: 'codi-eco-folio-1', status: 'SETTLED' });
      } else if (req.method === 'POST' && url === '/codi/refund') {
        send({ refundId: 'codi-eco-refund-1', status: 'SETTLED' });
      } else if (url === '/health') {
        send({ status: 'UP' });
      } else {
        res.writeHead(404);
        res.end(JSON.stringify({ error: 'not found' }));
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
  process.env.CODI_INSTITUTION_ID = 'INST-ECO-1';
  process.env.CODI_CERTIFICATE = '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----';
  process.env.CODI_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----';
  process.env.CODI_CLABE = '012180001234567899';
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

describe('CoDi ecosystem wire flow', () => {
  it('submits charges at the bank, settles, collects, and refunds', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const payResult = await handlers.get('payment')!({
      payload: { amount: 250, currency: 'MXN', receiverClabe: '012180001234567899', merchantName: 'Tienda Ejemplo' },
      metadata: { id: 'act-codi-pay' },
    });
    expect(payResult.success).toBe(true);
    expect(payResult.data.folio).toBe('codi-eco-folio-1');

    const qrRaw = Buffer.from(payResult.data.qrCode as string, 'base64').toString('utf8');
    expect(qrRaw.slice(-4)).toBe(crc16Ccitt(qrRaw.slice(0, -4)));
    expect(qrRaw).toContain('co.codi.banxico');

    const chargeRequest = requests.find((r) => r.url === '/codi/charge');
    const chargeBody = JSON.parse(chargeRequest!.body);
    expect(chargeBody.clabe).toBe('012180001234567899');
    expect(chargeBody.amount).toBe('250.00');

    const inquiryResult = await handlers.get('inquiry')!({
      payload: { transactionId: payResult.data.transactionId },
      metadata: { id: 'act-codi-inq' },
    });
    expect(inquiryResult.success).toBe(true);
    expect(inquiryResult.data.status).toBe('settled');
    expect(inquiryResult.data.found).toBe(true);

    const collectResult = await handlers.get('collect')!({
      payload: { amount: 80, currency: 'MXN', reference: 'ORDER-3', merchantName: 'Tienda Ejemplo' },
      metadata: { id: 'act-codi-collect' },
    });
    expect(collectResult.success).toBe(true);
    expect(collectResult.data.collectRequestId).toBe('codi-eco-folio-1');

    const refundResult = await handlers.get('refund')!({
      payload: { transactionId: payResult.data.transactionId, amount: 250 },
      metadata: { id: 'act-codi-refund' },
    });
    expect(refundResult.success).toBe(true);
    expect(refundResult.data.refundId).toBe('codi-eco-refund-1');
  });

  it('probes health against the configured endpoint', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.url === '/health')).toBe(true);
  });
});
