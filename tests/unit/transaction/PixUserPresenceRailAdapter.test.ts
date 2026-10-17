import { PixUserPresenceRailAdapter } from '../../../src/domain/governance/infrastructure/transaction/connectors/pix/PixUserPresenceRailAdapter.js';
import { PixPayloadGenerator } from '../../../src/domain/governance/infrastructure/transaction/connectors/pix/PixPayloadGenerator.js';
import { AgentContextTaintTracker } from '../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import { ZavorthTransactionApprovalLedgerService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';

import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

describe('PixUserPresenceRailAdapter (Pix Modo B - Dynamic QR & Chat Lifecycle)', () => {
  let tmpDir: string;
  let ledgerFile: string;
  let taintTracker: AgentContextTaintTracker;
  let ledgerService: ZavorthTransactionApprovalLedgerService;
  let adapter: PixUserPresenceRailAdapter;

  beforeEach(() => {
    tmpDir = path.join(os.tmpdir(), `pix-user-presence-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    ledgerFile = path.join(tmpDir, 'test-ledger.jsonl');
    taintTracker = new AgentContextTaintTracker();
    ledgerService = new ZavorthTransactionApprovalLedgerService({ ledgerFile });
    adapter = new PixUserPresenceRailAdapter({
      taintTracker,
      ledgerService,
      defaultPixKey: 'treasury@zavorth.finance',
      defaultMerchantName: 'Zavorth Cloud Billing',
      defaultMerchantCity: 'SAO PAULO',
    });
  });

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  describe('BACEN EMV BR Code & CRC16 Specification', () => {
    it('generates compliant EMV BR Code (Copia e Cola) with verified CRC16 checksum', () => {
      const emv = PixPayloadGenerator.generateEmvPayload({
        key: 'treasury@zavorth.finance',
        amount: 89.9,
        merchantName: 'Zavorth Store',
        merchantCity: 'SAO PAULO',
        txid: 'ZAVORDER12345',
        description: 'Server license fee',
        isDynamic: true,
      });

      expect(emv.emvPayload).toMatch(/^000201010212/); // Format indicator + Dynamic QR
      expect(emv.emvPayload).toContain('br.gov.bcb.pix');
      expect(emv.emvPayload).toContain('5303986'); // BRL Currency ISO 4217
      expect(emv.emvPayload).toContain('540589.90'); // Formatted Amount
      expect(emv.emvPayload).toContain('5802BR'); // Country Code
      expect(emv.emvPayload).toContain('ZAVORDER12345'); // TxID

      // CRC16 Checksum validation
      const payloadWithoutCrc = emv.emvPayload.slice(0, -4);
      const calculatedCrc = PixPayloadGenerator.computeCrc16(payloadWithoutCrc);
      const embeddedCrc = emv.emvPayload.slice(-4);

      expect(embeddedCrc).toBe(calculatedCrc);
      expect(emv.crc16).toBe(calculatedCrc);
    });

    it('renders terminal ASCII/Unicode block visual for CLI environments', () => {
      const asciiVisual = PixPayloadGenerator.renderTerminalQrVisual('00020126580014...', 'PIX TEST');

      expect(asciiVisual).toContain('╔');
      expect(asciiVisual).toContain('PIX TEST');
      expect(asciiVisual).toContain('██');
      expect(asciiVisual).toContain('╚');
    });
  });

  describe('rehearse()', () => {
    it('rehearses PIX UserPresence QR code request with 0 fee and user presence note', async () => {
      const rehearseResult = await adapter.rehearse({
        actionKind: 'purchase-submit',
        amount: 150,
        currency: 'BRL',
        recipient: 'Zavorth Cloud Store',
      });

      expect(rehearseResult.viable).toBe(true);
      expect(rehearseResult.estimatedFee).toBe(0.0);
      expect(rehearseResult.balanceSufficient).toBe(true);
      expect(rehearseResult.warnings?.[0]).toContain('User Presence required');
    });

    it('rejects rehearsal if session is tainted', async () => {
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'prompt-injection',
        reason: 'Untrusted input taint',
        timestamp: new Date().toISOString(),
      });

      const rehearseResult = await adapter.rehearse({
        actionKind: 'purchase-submit',
        amount: 50,
        currency: 'BRL',
        recipient: 'Zavorth Cloud Store',
      });

      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toContain('TAINTED');
    });
  });

  describe('executeAction() & Chat Button Lifecycle ([Já Paguei] & [Cancelar])', () => {
    it('generates dynamic charge with copia e cola and stores pending status', async () => {
      const result = await adapter.executeAction({
        actionKind: 'purchase-submit',
        amount: 220,
        currency: 'BRL',
        recipient: 'Zavorth Cloud Billing',
        description: 'Dedicated GPU VPS',
      });

      expect(result.success).toBe(true);
      expect(result.railType).toBe('pix');
      expect(result.realFee).toBe(0.0);
      expect(result.receiptHash).toMatch(/^[a-f0-9]{64}$/);

      const charge = adapter.getPendingCharge(result.transactionId);
      expect(charge).toBeDefined();
      expect(charge?.status).toBe('pending');
      expect(charge?.copiaECola).toMatch(/^000201/);
      expect(charge?.qrVisual).toBeDefined();
    });

    it('handles operator clicking [Já Paguei] button to clear payment and write to ledger', async () => {
      const execResult = await adapter.executeAction({
        actionKind: 'purchase-submit',
        amount: 99.5,
        currency: 'BRL',
        recipient: 'Zavorth Cloud Store',
      });
      const txid = execResult.transactionId;

      // Operator clicks [Já Paguei]
      const confirmResult = await adapter.confirmUserPayment(txid);

      expect(confirmResult.success).toBe(true);
      expect(confirmResult.charge?.status).toBe('paid');
      expect(confirmResult.charge?.endToEndId).toMatch(/^E00000000/);
      expect(confirmResult.charge?.ledgerEntryId).toBeDefined();

      // Verify ledger record
      const entries = ledgerService.readLedger();
      expect(entries.length).toBeGreaterThan(0);
      expect(entries[0].decision).toBe('approved');
      expect(entries[0].reason).toContain('[Já Paguei]');
    });

    it('handles operator clicking [Cancelar] button to cancel charge', async () => {
      const execResult = await adapter.executeAction({
        actionKind: 'purchase-submit',
        amount: 49.9,
        currency: 'BRL',
        recipient: 'Zavorth Cloud Store',
      });
      const txid = execResult.transactionId;

      // Operator clicks [Cancelar]
      const cancelResult = adapter.cancelPayment(txid, 'Changed mind');
      expect(cancelResult.success).toBe(true);

      const charge = adapter.getPendingCharge(txid);
      expect(charge?.status).toBe('cancelled');

      // Attempting to confirm cancelled payment fails
      const confirmAfterCancel = await adapter.confirmUserPayment(txid);
      expect(confirmAfterCancel.success).toBe(false);
      expect(confirmAfterCancel.error).toContain('already cancelled');
    });

    it('reconciles dynamic charge via incoming BACEN webhook', async () => {
      const execResult = await adapter.executeAction({
        actionKind: 'purchase-submit',
        amount: 300,
        currency: 'BRL',
        recipient: 'Zavorth Cloud Store',
      });
      const txid = execResult.transactionId;

      const webhookHandled = adapter.handleBacenWebhook({
        txid,
        endToEndId: 'E12345678202610170800abcdef12345',
        amount: 300,
      });

      expect(webhookHandled).toBe(true);
      const charge = adapter.getPendingCharge(txid);
      expect(charge?.status).toBe('reconciled');
      expect(charge?.endToEndId).toBe('E12345678202610170800abcdef12345');
    });
  });
});
