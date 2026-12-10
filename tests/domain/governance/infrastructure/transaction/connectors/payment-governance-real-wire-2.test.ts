/**
 * Governance Pix / SEPA Instant / CoDi connectors against loopback servers.
 *
 * Live mode means wire mode: charge creation, settlement checks, status
 * inquiries and refunds all hit the configured endpoint; paper QR payloads
 * carry a verifiable EMVCo CRC16.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { PixPaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/PixPaymentConnector.js';
import { SepaInstantPaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/SepaInstantPaymentConnector.js';
import { CoDiPaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/CoDiPaymentConnector.js';
import { ZavorthTransactionApprovalLedgerService } from '../../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';
import { crc16Ccitt } from '../../../../../../src/domain/ecosystem/infrastructure/connectors/shared/rail-transport.js';

interface CapturedRequest {
  method: string;
  url: string;
  authorization: string | undefined;
  body: string;
}

const requests: CapturedRequest[] = [];
let server: http.Server;
let baseUrl = '';

function pacs002(status: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Document><FIToFIPmtStsRpt><OrgnlGrpInfAndSts><Sts>${status}</Sts></OrgnlGrpInfAndSts></FIToFIPmtStsRpt></Document>`;
}

function ledger() {
  return new ZavorthTransactionApprovalLedgerService();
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
      const sendJson = (payload: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      const sendXml = (xml: string) => {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end(xml);
      };

      if (url === '/oauth/token') {
        sendJson({ access_token: 'pix-tok-1', expires_in: 3600 });
      } else if (req.method === 'POST' && url.startsWith('/v2/cob/') && url.endsWith('/refund')) {
        sendJson({ refundId: 'pix-refund-1', status: 'EM_DEVOLUCAO' });
      } else if (req.method === 'POST' && url.startsWith('/v2/cob/')) {
        sendJson({ txid: url.split('/').pop(), status: 'ATIVA', qrcode: 'pix-qr-from-psp' });
      } else if (req.method === 'GET' && url.startsWith('/v2/cob/')) {
        sendJson({ txid: url.split('/').pop(), status: 'CONCLUIDA' });
      } else if (url === '/pacs.008.001.08') {
        sendXml(pacs002('ACSP'));
      } else if (url === '/pacs.028.001.03' || url === '/pacs.004.001.09') {
        sendXml(pacs002('ACCC'));
      } else if (req.method === 'POST' && url === '/codi/charge') {
        sendJson({ folio: 'codi-folio-1', status: 'PENDING' });
      } else if (req.method === 'GET' && url.startsWith('/codi/charge/')) {
        sendJson({ folio: 'codi-folio-1', status: 'SETTLED' });
      } else if (req.method === 'POST' && url === '/codi/refund') {
        sendJson({ refundId: 'codi-refund-1', status: 'SETTLED' });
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

describe('PixPaymentConnector (live PSP wire)', () => {
  it('creates the charge at the PSP, settles on CONCLUIDA, and refunds', async () => {
    const connector = new PixPaymentConnector({
      pixKey: 'loja@example.com',
      clientId: 'pix-client-1',
      clientSecret: 'pix-secret-1',
      mode: 'live',
      baseUrl,
      ledgerService: ledger(),
    });

    const intent = await connector.initIntent({
      intentId: 'pay-pix-1',
      amount: 77.9,
      currency: 'BRL',
      merchant: 'Loja Exemplo',
      description: 'Order 5',
    });
    expect(intent.status).toBe('initiated');
    expect(requests.some((r) => r.url === '/oauth/token')).toBe(true);
    const chargeRequest = requests.find((r) => r.method === 'POST' && r.url.startsWith('/v2/cob/'));
    expect(chargeRequest?.authorization).toBe('Bearer pix-tok-1');
    const chargeBody = JSON.parse(chargeRequest!.body);
    expect(chargeBody.valor.original).toBe('77.90');
    expect(chargeBody.chave).toBe('loja@example.com');
    expect(connector.getStoredIntent('pay-pix-1')?.emvQrCode).toBe('pix-qr-from-psp');

    const execution = await connector.execute({
      intentId: 'pay-pix-1',
      allowLive: true,
      approvalToken: 'approval-1',
      confirmedByOwner: true,
    });
    expect(execution.status).toBe('executed');
    expect(execution.receipt).toMatch(/^ZAV/);

    const reconciled = await connector.reconcile(execution.executionId);
    expect(reconciled.status).toBe('reconciled');

    const refunded = await connector.reconcile(execution.executionId, true);
    expect(refunded.status).toBe('refunded');
    expect(refunded.refundReceiptId).toBe('pix-refund-1');
  });

  it('generates a paper BR Code with a valid EMV CRC16', async () => {
    const connector = new PixPaymentConnector({ pixKey: 'loja@example.com', mode: 'paper', ledgerService: ledger() });
    await connector.initIntent({
      intentId: 'pay-pix-paper',
      amount: 10,
      currency: 'BRL',
      merchant: 'Loja Exemplo',
      description: 'paper',
    });

    const qr = connector.getStoredIntent('pay-pix-paper')!.emvQrCode;
    expect(qr.startsWith('000201')).toBe(true);
    expect(qr.slice(-4)).toBe(crc16Ccitt(qr.slice(0, -4)));
  });
});

describe('SepaInstantPaymentConnector (live pacs wire)', () => {
  it('submits SCT Inst pacs.008, settles, inquires, and returns via pacs.004', async () => {
    const connector = new SepaInstantPaymentConnector({
      bic: 'DEUTDEFF',
      iban: 'DE89370400440532013000',
      certificate: '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----',
      privateKey: '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----',
      mode: 'live',
      baseUrl,
      ledgerService: ledger(),
    });

    const intent = await connector.initIntent({
      intentId: 'pay-sepa-1',
      amount: 120,
      currency: 'EUR',
      merchant: 'Partner GmbH',
      description: 'Invoice 11',
      metadata: { receiverBic: 'COBADEHD', receiverIban: 'DE27100777770209299700' },
    });
    expect(intent.status).toBe('initiated');

    const execution = await connector.execute({
      intentId: 'pay-sepa-1',
      allowLive: true,
      approvalToken: 'approval-1',
      confirmedByOwner: true,
    });
    expect(execution.status).toBe('executed');
    expect(String(execution.receipt)).toMatch(/^E2E/);

    const creditRequest = requests.find((r) => r.url === '/pacs.008.001.08');
    expect(creditRequest?.body).toContain('<Cd>SEPA</Cd>');
    expect(creditRequest?.body).toContain('<Amt Ccy="EUR">120.00</Amt>');
    expect(creditRequest?.body).toContain('DE27100777770209299700');

    const reconciled = await connector.reconcile(execution.executionId);
    expect(reconciled.status).toBe('reconciled');
    expect(requests.some((r) => r.url === '/pacs.028.001.03')).toBe(true);

    const refunded = await connector.reconcile(execution.executionId, true);
    expect(refunded.status).toBe('refunded');
    expect(String(refunded.refundReceiptId)).toMatch(/^REF/);
  });
});

describe('CoDiPaymentConnector (live wire)', () => {
  it('creates the charge at the bank, settles, and refunds', async () => {
    const connector = new CoDiPaymentConnector({
      institutionId: 'INST-001',
      certificate: '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----',
      privateKey: '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----',
      clabe: '012180001234567893',
      mode: 'live',
      baseUrl,
      ledgerService: ledger(),
    });

    const intent = await connector.initIntent({
      intentId: 'pay-codi-1',
      amount: 250,
      currency: 'MXN',
      merchant: 'Tienda Ejemplo',
      description: 'Order 3',
    });
    expect(intent.status).toBe('initiated');
    expect(connector.getStoredIntent('pay-codi-1')?.railFolio).toBe('codi-folio-1');
    const chargeRequest = requests.find((r) => r.url === '/codi/charge');
    expect(JSON.parse(chargeRequest!.body).clabe).toBe('012180001234567893');

    const qr = connector.getStoredIntent('pay-codi-1')!.qrCode;
    expect(qr.slice(-4)).toBe(crc16Ccitt(qr.slice(0, -4)));

    const execution = await connector.execute({
      intentId: 'pay-codi-1',
      allowLive: true,
      approvalToken: 'approval-1',
      confirmedByOwner: true,
    });
    expect(execution.status).toBe('executed');
    expect(execution.receipt).toBe('codi-folio-1');

    const reconciled = await connector.reconcile(execution.executionId);
    expect(reconciled.status).toBe('reconciled');

    const refunded = await connector.reconcile(execution.executionId, true);
    expect(refunded.status).toBe('refunded');
    expect(refunded.refundReceiptId).toBe('codi-refund-1');
  });
});
