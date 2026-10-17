import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import path from 'node:path';
import fs from 'node:fs';

import {
  BankIntegrationManifestSchema,
  type BankIntegrationManifest,
} from '../../../src/domain/governance/infrastructure/transaction/dynamic/BankIntegrationManifestSchema.js';
import { DynamicBankRailEnvelope } from '../../../src/domain/governance/infrastructure/transaction/dynamic/DynamicBankRailEnvelope.js';
import { DynamicBankCatalogRegistry } from '../../../src/domain/governance/infrastructure/transaction/dynamic/DynamicBankCatalogRegistry.js';
import { AgentContextTaintTracker } from '../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import type { ValueTransactionIntent } from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';

describe('DynamicBankRailEnvelope & BankIntegrationManifest (Phase 3.2.F)', () => {
  let taintTracker: AgentContextTaintTracker;
  let registry: DynamicBankCatalogRegistry;
  let validManifest: BankIntegrationManifest;

  beforeEach(() => {
    taintTracker = new AgentContextTaintTracker();
    registry = new DynamicBankCatalogRegistry({ taintTracker });

    validManifest = {
      id: 'test-bank',
      displayName: 'Test Bank Sandbox',
      country: 'BR',
      baseUrl: 'https://api.testbank.com.br',
      auth: {
        kind: 'api_key',
        headerName: 'x-api-key',
        keyVaultRef: 'TEST_BANK_KEY',
      },
      supportedRails: ['pix'],
      endpoints: {
        rehearse: {
          path: '/v1/pix/simulate',
          method: 'POST',
          headers: {},
          bodyTemplate: '{"amount":{{amount}},"pixKey":"{{recipient}}"}',
          responseExtractors: {
            transactionIdPath: 'id',
            copiaEColaPath: 'copiaECola',
          },
        },
        execute: {
          path: '/v1/pix/pay',
          method: 'POST',
          headers: {},
          bodyTemplate: '{"amount":{{amount}},"pixKey":"{{recipient}}"}',
          responseExtractors: {
            transactionIdPath: 'endToEndId',
            feePath: 'fee',
            statusPath: 'status',
          },
        },
      },
      limits: {
        maxPerTransaction: 2500,
        currency: 'BRL',
      },
      timeoutMs: 5000,
    };
  });

  describe('Zod Schema Validation for Manifests', () => {
    it('validates a compliant manifest successfully', () => {
      const result = BankIntegrationManifestSchema.safeParse(validManifest);
      expect(result.success).toBe(true);
    });

    it('rejects manifest with uppercase or invalid characters in id', () => {
      const invalid = { ...validManifest, id: 'Test_Bank!' };
      const result = BankIntegrationManifestSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('lowercase letters, digits, and hyphens');
      }
    });

    it('rejects manifest with non-URL baseUrl', () => {
      const invalid = { ...validManifest, baseUrl: 'not-a-valid-url' };
      const result = BankIntegrationManifestSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('valid URL');
      }
    });

    it('rejects manifest with invalid country length', () => {
      const invalid = { ...validManifest, country: 'BRAZIL' };
      const result = BankIntegrationManifestSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('2-letter ISO 3166-1');
      }
    });

    it('rejects manifest with non-positive transaction limit', () => {
      const invalid = {
        ...validManifest,
        limits: { maxPerTransaction: -50, currency: 'BRL' },
      };
      const result = BankIntegrationManifestSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });
  });

  describe('Hot-Mounting via DynamicBankCatalogRegistry', () => {
    it('registers valid manifest dynamically and makes it immediately available', () => {
      const registration = registry.registerDynamicRail(validManifest);
      expect(registration.success).toBe(true);
      expect(registration.railId).toBe('zavorth.rail.dynamic.test-bank');

      const retrieved = registry.getRail('zavorth.rail.dynamic.test-bank');
      expect(retrieved).toBeDefined();
      expect(retrieved?.id).toBe('zavorth.rail.dynamic.test-bank');
      expect(retrieved?.name).toBe('Test Bank Sandbox');
      expect(retrieved?.railType).toBe('pix');
    });

    it('rejects malformed manifest and returns descriptive error without crashing', () => {
      const registration = registry.registerDynamicRail({ id: 'broken' });
      expect(registration.success).toBe(false);
      expect(registration.error).toContain('Invalid bank manifest schema');
    });

    it('lists registered rails and supports dynamic unregistration', () => {
      registry.registerDynamicRail(validManifest);
      expect(registry.listRails()).toHaveLength(1);

      const removed = registry.unregisterDynamicRail('zavorth.rail.dynamic.test-bank');
      expect(removed).toBe(true);
      expect(registry.listRails()).toHaveLength(0);
    });

    it('loads canonical reference manifests from catalogs directory', () => {
      const catalogDir = path.resolve('src/domain/governance/infrastructure/transaction/catalogs/banks');
      if (fs.existsSync(catalogDir)) {
        const loadResult = registry.loadFromDirectory(catalogDir);
        expect(loadResult.registered).toBeGreaterThanOrEqual(2);
        expect(loadResult.errors).toHaveLength(0);

        const interRail = registry.getRail('zavorth.rail.dynamic.banco-inter');
        expect(interRail).toBeDefined();
        expect(interRail?.name).toBe('Banco Inter PJ Pix BaaS');

        const celcoinRail = registry.getRail('zavorth.rail.dynamic.celcoin-baas');
        expect(celcoinRail).toBeDefined();
        expect(celcoinRail?.name).toBe('Celcoin BaaS Pix & Payments');
      }
    });
  });

  describe('DynamicBankRailEnvelope - Lifecycle & Security Guardrails', () => {
    let envelope: DynamicBankRailEnvelope;

    beforeEach(() => {
      envelope = new DynamicBankRailEnvelope({
        manifest: validManifest,
        taintTracker,
        declaredFeeHint: 0.50,
      });
    });

    it('successfully rehearses valid transaction within ceilings', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 250.00,
        currency: 'BRL',
        recipient: '52998224725',
      };

      const result = await envelope.rehearse(intent);
      expect(result.viable).toBe(true);
      expect(result.estimatedFee).toBe(0.50);
      expect(result.feeCurrency).toBe('BRL');
      expect(result.quoteId).toBeDefined();
      expect(result.quoteId).toContain('quote-dyn-test-bank-');
    });

    it('rejects rehearse if amount exceeds manifest ceiling', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 3000.00, // Ceiling is 2500
        currency: 'BRL',
        recipient: '52998224725',
      };

      const result = await envelope.rehearse(intent);
      expect(result.viable).toBe(false);
      expect(result.error).toContain('exceeds bank ceiling of 2500 BRL');
    });

    it('rejects rehearse if currency does not match manifest limit currency', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 100.00,
        currency: 'USD', // Manifest requires BRL
        recipient: '52998224725',
      };

      const result = await envelope.rehearse(intent);
      expect(result.viable).toBe(false);
      expect(result.error).toContain('Currency mismatch');
    });

    it('fails closed immediately when session context is TAINTED', async () => {
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'prompt-injection',
        reason: 'Untrusted input taint',
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 50.00,
        currency: 'BRL',
        recipient: '52998224725',
      };

      // 1. Rehearse blocked
      const rehearseResult = await envelope.rehearse(intent);
      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toContain('Session context is TAINTED');

      // 2. Execute blocked
      const actionResult = await envelope.executeAction({
        actionKind: 'payment-submit',
        amount: 50.00,
        currency: 'BRL',
        recipient: '52998224725',
      });
      expect(actionResult.success).toBe(false);
      expect(actionResult.error).toContain('Sentinel');
    });

    it('executes action successfully and generates verifiable SHA-256 receipt', async () => {
      const actionResult = await envelope.executeAction({
        actionKind: 'payment-submit',
        amount: 150.00,
        currency: 'BRL',
        recipient: '52998224725',
        description: 'Dynamic rail purchase',
      });

      expect(actionResult.success).toBe(true);
      expect(actionResult.railType).toBe('pix');
      expect(actionResult.transactionId).toBeDefined();
      expect(actionResult.receiptHash).toBeDefined();
      expect(actionResult.receiptHash).toHaveLength(64); // SHA-256 hex digest
    });

    it('probes balance returning manifest metadata and declared currency', async () => {
      const balance = await envelope.probeBalance();
      expect(balance.balance).toBe(2500);
      expect(balance.currency).toBe('BRL');
      expect(balance.details?.manifestId).toBe('test-bank');
      expect(balance.details?.country).toBe('BR');
    });
  });
});
