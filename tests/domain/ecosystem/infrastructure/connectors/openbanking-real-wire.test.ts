/**
 * Open Banking client against a loopback bank server.
 *
 * The server stands in for the bank's HTTP boundary only: every request the
 * client makes (OAuth form, consent creation, Pix payment initiation) is
 * asserted on the wire, and identifiers in results must come from the
 * server's responses — never fabricated locally.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerOpenBanking } from '../../../../../src/domain/ecosystem/infrastructure/connectors/openbanking-payment/openbanking-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

interface CapturedRequest {
  method: string;
  url: string;
  authorization: string | undefined;
  contentType: string | undefined;
  body: string;
}

const requests: CapturedRequest[] = [];
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['OPEN_BANKING_CLIENT_ID', 'OPEN_BANKING_CLIENT_SECRET', 'OPEN_BANKING_PRIVATE_KEY'] as const;
const savedEnv = new Map<string, string | undefined>();

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerOpenBanking(ctx);
  return handlers;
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
        authorization: req.headers.authorization,
        contentType: req.headers['content-type'],
        body,
      });

      const send = (payload: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };

      if (req.url === '/token') {
        send({ access_token: 'tok-real-1', expires_in: 3600, token_type: 'Bearer' });
      } else if (req.url === '/consents') {
        send({ data: { consentId: 'consent-xyz', authorizationUrl: 'https://bank.example/authorize?consent=consent-xyz' } });
      } else if (req.url === '/payments/pix') {
        send({ data: { paymentId: 'pay-123', status: 'ACSP' } });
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
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  process.env.OPEN_BANKING_CLIENT_ID = 'client-real-1';
  process.env.OPEN_BANKING_CLIENT_SECRET = 'secret-real-1';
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

describe('Open Banking real wire flow', () => {
  it('exchanges a token, creates a consent, and initiates a Pix payment', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const consentResult = await handlers.get('consent')!({
      payload: { redirectUrl: 'https://zavorth.example/callback' },
      metadata: { id: 'act-consent' },
    });
    expect(consentResult.success).toBe(true);
    expect(consentResult.data.consentId).toBe('consent-xyz');
    expect(consentResult.data.authorizationUrl).toBe('https://bank.example/authorize?consent=consent-xyz');

    const payResult = await handlers.get('payment')!({
      payload: {
        intentId: 'intent-real-1',
        amount: 10,
        currency: 'BRL',
        merchant: 'loja@example.com',
        merchantPixKey: 'loja@example.com',
        consentId: 'consent-xyz',
        description: 'Order 42',
      },
      metadata: { id: 'act-pay' },
    });
    expect(payResult.success).toBe(true);
    expect(payResult.data.paymentId).toBe('pay-123');
    expect(payResult.data.consentId).toBe('consent-xyz');

    const tokenRequest = requests.find((r) => r.url === '/token');
    expect(tokenRequest?.method).toBe('POST');
    expect(tokenRequest?.contentType).toContain('application/x-www-form-urlencoded');
    expect(tokenRequest?.body).toContain('grant_type=client_credentials');

    const consentRequest = requests.find((r) => r.url === '/consents');
    expect(consentRequest?.authorization).toBe('Bearer tok-real-1');
    expect(JSON.parse(consentRequest!.body).data.permissions).toEqual(['payments']);

    const payRequest = requests.find((r) => r.url === '/payments/pix');
    expect(payRequest?.authorization).toBe('Bearer tok-real-1');
    const payBody = JSON.parse(payRequest!.body);
    expect(payBody.data.consentId).toBe('consent-xyz');
    expect(payBody.data.pix.valor).toBe('10.00');
    expect(payBody.data.pix.chave).toBe('loja@example.com');
  });

  it('reports healthy only after a real token exchange', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.url === '/token')).toBe(true);
  });
});
