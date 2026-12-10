/**
 * FedNow client against a loopback rail server.
 *
 * Asserts the real ISO 20022 wire behavior: pacs.008 credit transfer out,
 * pacs.004 return out, pacs.028 status request out, and status mapping from
 * the pacs.002 response. RJCT responses must surface as failures.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerFedNow } from '../../../../../src/domain/ecosystem/infrastructure/connectors/fednow-payment/fednow-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

interface CapturedRequest {
  url: string;
  body: string;
}

const requests: CapturedRequest[] = [];
let rejectCreditTransfers = false;
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['FEDNOW_PARTICIPANT_ID', 'FEDNOW_CERTIFICATE', 'FEDNOW_PRIVATE_KEY', 'FEDNOW_ROUTING_NUMBER'] as const;
const savedEnv = new Map<string, string | undefined>();

function pacs002(status: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.002.001.10"><FIToFIPmtStsRpt><GrpHdr><MsgId>RESP-1</MsgId></GrpHdr><OrgnlGrpInfAndSts><OrgnlMsgId>MSGREQ</OrgnlMsgId><Sts>${status}</Sts></OrgnlGrpInfAndSts></FIToFIPmtStsRpt></Document>`;
}

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerFedNow(ctx);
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
        res.end(pacs002(rejectCreditTransfers ? 'RJCT' : 'ACSP'));
      } else if (req.url === '/pacs.004.001.09') {
        res.end(pacs002('ACCC'));
      } else if (req.url === '/pacs.028.001.03') {
        res.end(pacs002('ACCC'));
      } else {
        res.end(pacs002('ACSP'));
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
  rejectCreditTransfers = false;
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  process.env.FEDNOW_PARTICIPANT_ID = 'participant-021000089';
  process.env.FEDNOW_CERTIFICATE = '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----';
  process.env.FEDNOW_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----';
  process.env.FEDNOW_ROUTING_NUMBER = '021000089';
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

const PAY_PAYLOAD = {
  amount: 25.5,
  currency: 'USD',
  senderAccountNumber: 'acct-sender-1',
  receiverRoutingNumber: '091000022',
  receiverAccountNumber: 'acct-receiver-9',
  description: 'Invoice 7',
};

describe('FedNow real wire flow', () => {
  it('submits pacs.008, maps pacs.002, refunds via pacs.004, and inquires via pacs.028', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const payResult = await handlers.get('payment')!({ payload: PAY_PAYLOAD, metadata: { id: 'act-pay' } });
    expect(payResult.success).toBe(true);
    expect(payResult.data.status).toBe('initiated');
    expect(payResult.data.statusDetail).toBe('ACSP');
    const transactionId = payResult.data.transactionId as string;
    expect(transactionId).toMatch(/^MSG/);

    const creditRequest = requests.find((r) => r.url === '/pacs.008.001.08');
    expect(creditRequest?.body).toContain('<CdtTrfTxInf>');
    expect(creditRequest?.body).toContain('<Amt Ccy="USD">25.50</Amt>');
    expect(creditRequest?.body).toContain('091000022');
    expect(creditRequest?.body).toContain('acct-receiver-9');
    expect(creditRequest?.body).toContain(transactionId);

    const inquiryResult = await handlers.get('inquiry')!({
      payload: { transactionId },
      metadata: { id: 'act-inq' },
    });
    expect(inquiryResult.success).toBe(true);
    expect(inquiryResult.data.status).toBe('ACCC');
    expect(inquiryResult.data.found).toBe(true);
    expect(requests.some((r) => r.url === '/pacs.028.001.03' && r.body.includes(transactionId))).toBe(true);

    const refundResult = await handlers.get('refund')!({
      payload: { originalTransactionId: transactionId, amount: 25.5 },
      metadata: { id: 'act-ref' },
    });
    expect(refundResult.success).toBe(true);
    expect(refundResult.data.refunded).toBe(true);
    expect(refundResult.data.statusDetail).toBe('ACCC');
    expect(requests.some((r) => r.url === '/pacs.004.001.09' && r.body.includes(transactionId))).toBe(true);
  });

  it('surfaces RJCT pacs.002 responses as execution failures', async () => {
    rejectCreditTransfers = true;
    const handlers = await captureHandlers({ baseUrl });

    const payResult = await handlers.get('payment')!({ payload: PAY_PAYLOAD, metadata: { id: 'act-rjct' } });

    expect(payResult.success).toBe(false);
    expect(String(payResult.error)).toContain('FEDNOW_REJECTED');
  });

  it('probes health with a real pacs.028 status request', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.url === '/pacs.028.001.03')).toBe(true);
  });
});
