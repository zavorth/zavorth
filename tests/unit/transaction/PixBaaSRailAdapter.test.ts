import { PixBaaSRailAdapter } from '../../../src/domain/governance/infrastructure/transaction/connectors/pix/PixBaaSRailAdapter.js';
import { PixPayloadGenerator } from '../../../src/domain/governance/infrastructure/transaction/connectors/pix/PixPayloadGenerator.js';
import { AgentContextTaintTracker } from '../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import { ZavorthTransactionApprovalLedgerService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';
import type { ValueTransactionIntent } from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';

import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

describe('PixBaaSRailAdapter (Pix Modo A - Autonomous BaaS)', () => {
  let tmpDir: string;
  let ledgerFile: string;
  let taintTracker: AgentContextTaintTracker;
  let ledgerService: ZavorthTransactionApprovalLedgerService;
  let adapter: PixBaaSRailAdapter;

  beforeEach(() => {
    tmpDir = path.join(os.tmpdir(), `pix-baas-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    ledgerFile = path.join(tmpDir, 'test-ledger.jsonl');
    taintTracker = new AgentContextTaintTracker();
    ledgerService = new ZavorthTransactionApprovalLedgerService({ ledgerFile });
    adapter = new PixBaaSRailAdapter({
      taintTracker,
      ledgerService,
      ispb: '12345678',
      maxPerTransactionLimit: 5000,
    });
  });

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  describe('PixPayloadGenerator DICT validation', () => {
    it('detects and validates CPF keys', () => {
      // Valid CPF with check digits: 52998224725
      expect(PixPayloadGenerator.detectPixKeyType('52998224725')).toBe('cpf');
      expect(PixPayloadGenerator.detectPixKeyType('529.982.247-25')).toBe('cpf');
      expect(PixPayloadGenerator.isValidPixKey('52998224725')).toBe(true);

      // Invalid CPF check digits
      expect(PixPayloadGenerator.detectPixKeyType('11122233344')).toBe('invalid');
      expect(PixPayloadGenerator.detectPixKeyType('00000000000')).toBe('invalid');
    });

    it('detects and validates CNPJ keys', () => {
      // Valid CNPJ: 00000000000191 (Banco do Brasil)
      expect(PixPayloadGenerator.detectPixKeyType('00000000000191')).toBe('cnpj');
      expect(PixPayloadGenerator.detectPixKeyType('00.000.000/0001-91')).toBe('cnpj');
      expect(PixPayloadGenerator.isValidPixKey('00000000000191')).toBe(true);

      // Invalid CNPJ
      expect(PixPayloadGenerator.detectPixKeyType('00000000000199')).toBe('invalid');
    });

    it('detects and validates Email keys', () => {
      expect(PixPayloadGenerator.detectPixKeyType('finance@company.com.br')).toBe('email');
      expect(PixPayloadGenerator.isValidPixKey('finance@company.com.br')).toBe(true);
      expect(PixPayloadGenerator.detectPixKeyType('invalid-email-no-at')).toBe('invalid');
    });

    it('detects and validates Phone keys (+55 or DDD+Number)', () => {
      expect(PixPayloadGenerator.detectPixKeyType('+5511999998888')).toBe('phone');
      expect(PixPayloadGenerator.detectPixKeyType('11999998888')).toBe('phone');
      expect(PixPayloadGenerator.normalizePixKey('11999998888')).toBe('+5511999998888');
    });

    it('detects and validates Random EVP UUID keys', () => {
      const validUuid = '123e4567-e89b-12d3-a456-426614174000';
      expect(PixPayloadGenerator.detectPixKeyType(validUuid)).toBe('random_key');
      expect(PixPayloadGenerator.isValidPixKey(validUuid)).toBe(true);
      expect(PixPayloadGenerator.detectPixKeyType('not-a-valid-uuid')).toBe('invalid');
    });
  });

  describe('rehearse()', () => {
    it('successfully rehearses valid PIX transfer with 0.0 fee and DICT confirmation', async () => {
      adapter.registerDictKey('finance@aws.amazon.com', {
        receiverName: 'Amazon Web Services Brasil',
        ispb: '12345678',
        bankName: 'Banco Central Sandbox',
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 350.5,
        currency: 'BRL',
        recipient: 'finance@aws.amazon.com',
      };

      const result = await adapter.rehearse(intent);

      expect(result.viable).toBe(true);
      expect(result.estimatedFee).toBe(0.0);
      expect(result.feeCurrency).toBe('BRL');
      expect(result.balanceSufficient).toBe(true);
      expect(result.networkHealthy).toBe(true);
      expect(result.quoteId).toBeDefined();
      expect(result.warnings?.[0]).toContain('Amazon Web Services Brasil');
    });

    it('rejects rehearsal if recipient key is not a valid DICT format', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 100,
        currency: 'BRL',
        recipient: 'invalid_pix_string_123',
      };

      const result = await adapter.rehearse(intent);

      expect(result.viable).toBe(false);
      expect(result.error).toContain('not a valid PIX DICT key');
    });

    it('fails closed when session is tainted by Sentinel', async () => {
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'prompt-injection',
        reason: 'Untrusted input taint',
        timestamp: new Date().toISOString(),
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 50,
        currency: 'BRL',
        recipient: '52998224725',
      };

      const result = await adapter.rehearse(intent);

      expect(result.viable).toBe(false);
      expect(result.error).toContain('TAINTED');
    });

    it('rejects rehearsal when amount exceeds PIX cap', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 100000, // exceeds cap: 50000
        currency: 'BRL',
        recipient: '52998224725',
      };

      const result = await adapter.rehearse(intent);

      expect(result.viable).toBe(false);
      expect(result.error).toContain('exceeds PIX transaction cap');
    });
  });

  describe('executeAction() & Settlement in Ledger', () => {
    it('executes autonomous PIX transfer issuing BACEN End-to-End ID and ledger entry', async () => {
      const result = await adapter.executeAction({
        actionKind: 'payment-submit',
        amount: 1250,
        currency: 'BRL',
        recipient: '00000000000191',
        description: 'Monthly cloud infra payment',
      });

      expect(result.success).toBe(true);
      expect(result.railType).toBe('pix');
      expect(result.realFee).toBe(0.0);
      expect(result.declaredFeeHint).toBe(0.0);
      expect(result.transactionId).toMatch(/^E12345678\d{12}[a-z0-9]{11}$/);
      expect(result.receiptHash).toMatch(/^[a-f0-9]{64}$/);

      // Verify ledger has recorded the approval entry
      const ledgerEntries = ledgerService.readLedger();
      expect(ledgerEntries.length).toBeGreaterThan(0);
      expect(ledgerEntries[0].decision).toBe('approved');
      expect(ledgerEntries[0].reason).toContain('PIX transfer liquidated');
      expect(ledgerEntries[0].reason).toContain(result.transactionId);
    });

    it('blocks execution when session is tainted', async () => {
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'prompt-injection',
        reason: 'Untrusted taint detected',
        timestamp: new Date().toISOString(),
      });

      const result = await adapter.executeAction({
        actionKind: 'payment-submit',
        amount: 100,
        currency: 'BRL',
        recipient: '00000000000191',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('TAINTED');
    });
  });

  describe('probeBalance()', () => {
    it('returns balance probe details with zero-fee model', async () => {
      const probe = await adapter.probeBalance();

      // No Pix BaaS balance API configured: honest unavailable.
      expect(probe.balance).toBe(0);
      expect(probe.isStale).toBe(true);
      expect(probe.currency).toBe('BRL');
      expect(probe.details?.feeModel).toBe('zero_fee');
    });
  });
});
