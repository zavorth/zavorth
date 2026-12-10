/**
 * Governance payment connectors against loopback rail servers.
 *
 * Live mode must mean wire mode: identifiers and statuses in results come
 * from the server responses, and reconciliation/refund hit the rail.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { StripePaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/StripePaymentConnector.js';
import { OpenBankingPaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/OpenBankingPaymentConnector.js';
import { FedNowPaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/FedNowPaymentConnector.js';
import { UPIPaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/UPIPaymentConnector.js';
import { ZavorthTransactionApprovalLedgerService } from '../../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';

interface CapturedRequest {
  method: string;
  url: string;
  authorization: string | undefined;
  body: string;
}

const requests: CapturedRequest[] = [];
let server: http.Server;
let baseUrl = '';

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      requests.push({
        method: req.method ?? '',
        url: req.url ?? '',
        authorization: req.headers.authorization,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      const send = (payload: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      const url = req.url ?? '';
      const pacs002 = (status: string) =>
        `<?xml version="1.0" encoding="UTF-8"?><Document><FIToFIPmtStsRpt><OrgnlGrpInfAndSts><Sts>${status}</Sts></OrgnlGrpInfAndSts></FIToFIPmtStsRpt></Document>`;
      if (url === '/token') {
        send({ access_token: 'tok-gov', expires_in: 3600, token_type: 'Bearer' });
      } else if (url === '/consents') {
        send({ data: { consentId: 'consent-gov-1', authorizationUrl: 'https://bank.example/authorize' } });
      } else if (req.method === 'POST' && url === '/payments/pix') {
        send({ data: { paymentId: 'pay-gov-1', status: 'ACSP' } });
      } else if (url === '/payments/pix/pay-gov-1') {
        send({ data: { paymentId: 'pay-gov-1', status: 'ACCC' } });
      } else if (url === '/pacs.008.001.08') {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end(pacs002('ACSP'));
      } else if (url === '/pacs.028.001.03' || url === '/pacs.004.001.09') {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end(pacs002('ACCC'));
      } else if (req.method === 'POST' && url === '/pay') {
        send({ txnId: 'upi-gov-txn-1', status: 'PENDING' });
      } else if (url === '/status/upi-gov-txn-1') {
        send({ status: 'SUCCESS' });
      } else if (req.method === 'POST' && url === '/refund') {
        send({ refundId: 'upi-gov-refund-1', status: 'SUCCESS' });
      } else if (req.method === 'POST' && url === '/v1/payment_intents') {
        send({ id: 'pi_stripe_1', status: 'requires_payment_method' });
      } else if (req.method === 'POST' && url === '/v1/payment_intents/pi_stripe_1/confirm') {
        send({ id: 'pi_stripe_1', status: 'succeeded' });
      } else if (req.method === 'GET' && url === '/v1/payment_intents/pi_stripe_1') {
        send({ id: 'pi_stripe_1', status: 'succeeded' });
      } else if (req.method === 'POST' && url === '/v1/refunds') {
        send({ id: 're_stripe_1', status: 'succeeded' });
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
});

describe('StripePaymentConnector (live wire)', () => {
  it('creates, confirms, reconciles, and refunds through the Stripe API', async () => {
    const connector = new StripePaymentConnector({
      apiKey: 'sk_test_real_1',
      mode: 'live',
      baseUrl,
      ledgerService: new ZavorthTransactionApprovalLedgerService(),
    });

    const intent = await connector.initIntent({
      intentId: 'pay-stripe-1',
      amount: 29.99,
      currency: 'USD',
      merchant: 'Amazon',
      description: 'Invoice 42',
    });
    expect(intent.status).toBe('initiated');
    expect(intent.mode).toBe('live');

    const createRequest = requests.find((r) => r.url === '/v1/payment_intents');
    expect(createRequest?.authorization).toBe(`Basic ${Buffer.from('sk_test_real_1:').toString('base64')}`);
    expect(createRequest?.body).toContain('amount=2999');
    expect(createRequest?.body).toContain('currency=usd');

    const execution = await connector.execute({
      intentId: 'pay-stripe-1',
      allowLive: true,
      approvalToken: 'approval-ledger-entry-1',
      confirmedByOwner: true,
    });
    expect(execution.status).toBe('executed');
    expect(execution.receipt).toBe('pi_stripe_1');
    expect(requests.some((r) => r.url === '/v1/payment_intents/pi_stripe_1/confirm')).toBe(true);

    const reconciled = await connector.reconcile(execution.executionId);
    expect(reconciled.status).toBe('reconciled');
    expect(reconciled.ledgerConfirmed).toBe(true);

    const refunded = await connector.reconcile(execution.executionId, true);
    expect(refunded.status).toBe('refunded');
    expect(refunded.refundReceiptId).toBe('re_stripe_1');
    expect(requests.some((r) => r.url === '/v1/refunds')).toBe(true);
  });

  it('rejects live execution without the approval artifact', async () => {
    const connector = new StripePaymentConnector({
      apiKey: 'sk_test_real_1',
      mode: 'live',
      baseUrl,
      ledgerService: new ZavorthTransactionApprovalLedgerService(),
    });
    await connector.initIntent({
      intentId: 'pay-stripe-2',
      amount: 5,
      currency: 'USD',
      merchant: 'Amazon',
      description: 'Invoice 43',
    });

    const execution = await connector.execute({ intentId: 'pay-stripe-2', allowLive: true });

    expect(execution.status).toBe('rejected');
  });
});

describe('OpenBankingPaymentConnector (live delegation)', () => {
  it('initiates through the bank, executes on settled status, and reconciles', async () => {
    const connector = new OpenBankingPaymentConnector({
      clientId: 'client-gov-1',
      clientSecret: 'secret-gov-1',
      mode: 'live',
      baseUrl,
      ledgerService: new ZavorthTransactionApprovalLedgerService(),
    });

    const intent = await connector.initIntent({
      intentId: 'pay-ob-1',
      amount: 42.5,
      currency: 'BRL',
      merchant: 'loja@example.com',
      description: 'Order 7',
    });
    expect(intent.status).toBe('initiated');
    expect(requests.some((r) => r.url === '/token')).toBe(true);
    expect(requests.some((r) => r.url === '/consents')).toBe(true);
    expect(requests.some((r) => r.url === '/payments/pix')).toBe(true);

    const execution = await connector.execute({
      intentId: 'pay-ob-1',
      allowLive: true,
      approvalToken: 'approval-1',
      confirmedByOwner: true,
    });
    expect(execution.status).toBe('executed');
    expect(execution.receipt).toBe('pay-gov-1');

    const reconciled = await connector.reconcile(execution.executionId);
    expect(reconciled.status).toBe('reconciled');
    expect(reconciled.ledgerConfirmed).toBe(true);

    const refundAttempt = await connector.reconcile(execution.executionId, true);
    expect(refundAttempt.status).toBe('discrepancy');
    expect(refundAttempt.refunded).toBe(false);
  });
});

describe('FedNowPaymentConnector (live delegation)', () => {
  it('submits pacs.008 at intent, settles on pacs.002 status, and refunds via pacs.004', async () => {
    const connector = new FedNowPaymentConnector({
      participantId: 'participant-021000089',
      certificate: '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----',
      privateKey: '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----',
      routingNumber: '021000089',
      mode: 'live',
      baseUrl,
      ledgerService: new ZavorthTransactionApprovalLedgerService(),
    } as never);

    const intent = await connector.initIntent({
      intentId: 'pay-fdn-1',
      amount: 25.5,
      currency: 'USD',
      merchant: 'Store',
      description: 'Invoice 7',
      metadata: {
        senderAccountNumber: 'a1',
        receiverRoutingNumber: '091000022',
        receiverAccountNumber: 'a9',
      },
    } as never);
    expect(intent.status).toBe('initiated');
    expect(requests.some((r) => r.url === '/pacs.008.001.08')).toBe(true);

    const execution = await connector.execute({
      intentId: 'pay-fdn-1',
      allowLive: true,
      approvalToken: 'approval-1',
      confirmedByOwner: true,
    } as never);
    expect(execution.status).toBe('executed');
    expect(String(execution.receipt)).toMatch(/^MSG/);

    const reconciled = await connector.reconcile(execution.executionId);
    expect(reconciled.status).toBe('reconciled');

    const refunded = await connector.reconcile(execution.executionId, true);
    expect(refunded.status).toBe('refunded');
    expect(String(refunded.refundReceiptId)).toMatch(/^REF/);
    expect(requests.some((r) => r.url === '/pacs.004.001.09')).toBe(true);
  });
});

describe('UPIPaymentConnector (live delegation)', () => {
  it('submits signed pay, settles on gateway SUCCESS, and refunds through the gateway', async () => {
    const connector = new UPIPaymentConnector({
      merchantId: 'merchant-gov-1',
      merchantKey: 'merchant-key-gov-1',
      vpa: 'zavorth@okbank',
      mode: 'live',
      baseUrl,
      ledgerService: new ZavorthTransactionApprovalLedgerService(),
    });

    const intent = await connector.initIntent({
      intentId: 'pay-upi-1',
      amount: 10,
      currency: 'INR',
      merchant: 'Store',
      description: 'Invoice 8',
      metadata: { payerVpa: 'payer@okbank' },
    });
    expect(intent.status).toBe('initiated');

    const execution = await connector.execute({
      intentId: 'pay-upi-1',
      allowLive: true,
      approvalToken: 'approval-1',
      confirmedByOwner: true,
    });
    expect(execution.status).toBe('executed');
    expect(execution.receipt).toBe('upi-gov-txn-1');

    const reconciled = await connector.reconcile(execution.executionId);
    expect(reconciled.status).toBe('reconciled');

    const refunded = await connector.reconcile(execution.executionId, true);
    expect(refunded.status).toBe('refunded');
    expect(refunded.refundReceiptId).toBe('upi-gov-refund-1');
    expect(requests.some((r) => r.url === '/pay')).toBe(true);
    expect(requests.some((r) => r.url === '/status/upi-gov-txn-1')).toBe(true);
  });
});
