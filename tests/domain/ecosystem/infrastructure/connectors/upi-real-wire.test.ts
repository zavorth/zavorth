/**
 * UPI client against a loopback PSP-gateway server.
 *
 * Verifies the signed wire contract (HMAC-SHA256 over timestamp.body with the
 * merchant key), gateway-issued transaction identifiers in results, refund
 * failure surfacing, and the real upi:// intent deep link generation.
 */

import * as http from 'node:http';
import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerUpi } from '../../../../../src/domain/ecosystem/infrastructure/connectors/upi-payment/upi-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

interface CapturedRequest {
  method: string;
  url: string;
  merchantId: string | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
  body: string;
}

const MERCHANT_KEY = 'test-merchant-key-123';
const requests: CapturedRequest[] = [];
let failRefunds = false;
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['UPI_MERCHANT_ID', 'UPI_MERCHANT_KEY', 'UPI_VPA'] as const;
const savedEnv = new Map<string, string | undefined>();

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerUpi(ctx);
  return handlers;
}

function expectedSignature(timestamp: string, body: string): string {
  return createHmac('sha256', MERCHANT_KEY).update(`${timestamp}.${body}`).digest('hex');
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      requests.push({
        method: req.method ?? '',
        url: req.url ?? '',
        merchantId: req.headers['x-merchant-id'] as string | undefined,
        timestamp: req.headers['x-timestamp'] as string | undefined,
        signature: req.headers['x-signature'] as string | undefined,
        body,
      });

      const send = (payload: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };

      if (req.url === '/pay') {
        send({ txnId: 'upi-gw-txn-1', status: 'PENDING' });
      } else if (req.url === '/collect') {
        send({ collectId: 'upi-gw-collect-1', status: 'PENDING' });
      } else if (req.url === '/refund') {
        send(failRefunds ? { status: 'FAILURE', code: 'REFUND_REJECTED' } : { refundId: 'upi-gw-refund-1', status: 'SUCCESS' });
      } else if (req.url === '/health') {
        send({ status: 'UP' });
      } else {
        res.writeHead(404);
        res.end(JSON.stringify({ error: 'not found' }));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  requests.length = 0;
  failRefunds = false;
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  process.env.UPI_MERCHANT_ID = 'merchant-42';
  process.env.UPI_MERCHANT_KEY = MERCHANT_KEY;
  process.env.UPI_VPA = 'zavorth@okbank';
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

describe('UPI signed gateway wire flow', () => {
  it('submits signed pay, collect, and refund requests', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const payResult = await handlers.get('payment')!({
      payload: { intentId: 'intent-upi-1', amount: 99.9, currency: 'INR', payerVpa: 'payer@okbank', merchantName: 'Zavorth Store', description: 'Order 9' },
      metadata: { id: 'act-pay' },
    });
    expect(payResult.success).toBe(true);
    expect(payResult.data.gatewayTxnId).toBe('upi-gw-txn-1');
    expect(payResult.data.gatewayStatus).toBe('PENDING');
    expect(String(payResult.data.upiUrl)).toMatch(/^upi:\/\/pay\?pa=zavorth@okbank&pn=Zavorth%20Store&am=99\.90&cu=INR/);

    const payRequest = requests.find((r) => r.url === '/pay');
    expect(payRequest?.merchantId).toBe('merchant-42');
    expect(payRequest?.signature).toBe(expectedSignature(payRequest!.timestamp!, payRequest!.body));
    const payBody = JSON.parse(payRequest!.body);
    expect(payBody.payeeVpa).toBe('zavorth@okbank');
    expect(payBody.amount).toBe('99.90');

    const collectResult = await handlers.get('collect')!({
      payload: { intentId: 'intent-upi-2', amount: 10, currency: 'INR', payerVpa: 'payer@okbank' },
      metadata: { id: 'act-collect' },
    });
    expect(collectResult.success).toBe(true);
    expect(collectResult.data.collectRequestId).toBe('upi-gw-collect-1');

    const refundResult = await handlers.get('refund')!({
      payload: { transactionId: 'upi-gw-txn-1', amount: 99.9 },
      metadata: { id: 'act-refund' },
    });
    expect(refundResult.success).toBe(true);
    expect(refundResult.data.refunded).toBe(true);
    expect(refundResult.data.refundId).toBe('upi-gw-refund-1');

    const refundRequest = requests.find((r) => r.url === '/refund');
    expect(refundRequest?.signature).toBe(expectedSignature(refundRequest!.timestamp!, refundRequest!.body));
  });

  it('surfaces gateway refund failures instead of fake success', async () => {
    failRefunds = true;
    const handlers = await captureHandlers({ baseUrl });

    const refundResult = await handlers.get('refund')!({
      payload: { transactionId: 'upi-gw-txn-1', amount: 99.9 },
      metadata: { id: 'act-refund-fail' },
    });

    expect(refundResult.success).toBe(false);
    expect(String(refundResult.error)).toContain('UPI_REFUND_FAILED');
  });

  it('reports healthy after a signed gateway health probe', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.url === '/health')).toBe(true);
  });
});
