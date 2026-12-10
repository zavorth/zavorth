/**
 * SEPA Instant ecosystem client against a loopback rail server.
 *
 * Verifies real pacs.008 submission, pacs.002 status mapping, pacs.028
 * inquiry, pacs.004 refund, IBAN verification, and fail-closed behavior
 * without configured credentials.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerSepa } from '../../../../../src/domain/ecosystem/infrastructure/connectors/sepa-instant-payment/sepa-instant-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

const requests: Array<{ url: string; body: string }> = [];
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['SEPA_BIC', 'SEPA_IBAN', 'SEPA_CERTIFICATE', 'SEPA_PRIVATE_KEY'] as const;
const savedEnv = new Map<string, string | undefined>();

function pacs002(status: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Document><FIToFIPmtStsRpt><OrgnlGrpInfAndSts><Sts>${status}</Sts></OrgnlGrpInfAndSts></FIToFIPmtStsRpt></Document>`;
}

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerSepa(ctx);
  return handlers;
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      requests.push({ url: req.url ?? '', body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      if (req.url === '/pacs.008.001.08') {
        res.end(pacs002('ACSP'));
      } else {
        res.end(pacs002('ACCC'));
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

function configureEnv(): void {
  process.env.SEPA_BIC = 'DEUTDEFF';
  process.env.SEPA_IBAN = 'DE89370400440532013000';
  process.env.SEPA_CERTIFICATE = '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----';
  process.env.SEPA_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----';
}

describe('SEPA Instant ecosystem wire flow', () => {
  it('submits pacs.008, inquires via pacs.028, and refunds via pacs.004', async () => {
    configureEnv();
    const handlers = await captureHandlers({ baseUrl });

    const payResult = await handlers.get('payment')!({
      payload: { amount: 120, currency: 'EUR', receiverBic: 'COBADEHD', receiverIban: 'DE27100777770209299700', description: 'Invoice 11' },
      metadata: { id: 'act-sepa-pay' },
    });
    expect(payResult.success).toBe(true);
    expect(payResult.data.statusDetail).toBe('ACSP');
    const transactionId = payResult.data.transactionId as string;
    expect(transactionId).toMatch(/^SEPA/);

    const creditRequest = requests.find((r) => r.url === '/pacs.008.001.08');
    expect(creditRequest?.body).toContain('<Cd>SEPA</Cd>');
    expect(creditRequest?.body).toContain('<Amt Ccy="EUR">120.00</Amt>');
    expect(creditRequest?.body).toContain('DE27100777770209299700');

    const inquiryResult = await handlers.get('inquiry')!({
      payload: { transactionId },
      metadata: { id: 'act-sepa-inq' },
    });
    expect(inquiryResult.success).toBe(true);
    expect(inquiryResult.data.status).toBe('ACCC');

    const refundResult = await handlers.get('refund')!({
      payload: { originalTransactionId: transactionId, amount: 120 },
      metadata: { id: 'act-sepa-ref' },
    });
    expect(refundResult.success).toBe(true);
    expect(refundResult.data.refunded).toBe(true);
    expect(String(refundResult.data.refundId)).toMatch(/^REF/);
    expect(requests.some((r) => r.url === '/pacs.004.001.09')).toBe(true);
  });

  it('refuses payment execution without configured credentials', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const payResult = await handlers.get('payment')!({
      payload: { amount: 10, currency: 'EUR', receiverBic: 'COBADEHD', receiverIban: 'DE27100777770209299700' },
      metadata: { id: 'act-sepa-nocfg' },
    });

    expect(payResult.success).toBe(false);
    expect(payResult.errorCode).toBe('NOT_CONFIGURED');
    expect(requests).toHaveLength(0);
  });

  it('verifies IBANs locally and probes health via pacs.028', async () => {
    configureEnv();
    const handlers = await captureHandlers({ baseUrl });

    const verifyResult = await handlers.get('verify_iban')!({
      payload: { iban: 'DE89370400440532013000' },
      metadata: { id: 'act-sepa-iban' },
    });
    expect(verifyResult.success).toBe(true);
    expect(verifyResult.data.valid).toBe(true);
    expect(verifyResult.data.countryCode).toBe('DE');

    const health = await handlers.get('health_check')!({ payload: {} });
    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.url === '/pacs.028.001.03')).toBe(true);
  });
});
