import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

import {
  TransactionCredentialResolverService,
  TRANSACTION_CREDENTIAL_MISSING_MESSAGE,
} from '../../../src/domain/governance/infrastructure/transaction/TransactionCredentialResolverService.js';
import { PixBaaSRailAdapter } from '../../../src/domain/governance/infrastructure/transaction/connectors/pix/PixBaaSRailAdapter.js';
import { PixUserPresenceRailAdapter } from '../../../src/domain/governance/infrastructure/transaction/connectors/pix/PixUserPresenceRailAdapter.js';
import { BaaIssuanceVirtualCardRailAdapter } from '../../../src/domain/governance/infrastructure/transaction/adapters/BaaIssuanceVirtualCardRailAdapter.js';
import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { ZavorthTransactionApprovalLedgerService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';
import { ZavorthTransactionJustInTimeExecutionService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionJustInTimeExecutionService.js';
import { AgentContextTaintTracker } from '../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import type { ValueTransactionIntent } from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';

describe('Live Execution & Credential Activation (Value Hub v3.2 Real-World Plane)', () => {
  let tmpDir: string;
  let ledgerFile: string;
  let taintTracker: AgentContextTaintTracker;
  let ledgerService: ZavorthTransactionApprovalLedgerService;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    tmpDir = path.join(os.tmpdir(), `live-exec-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    ledgerFile = path.join(tmpDir, 'test-ledger.jsonl');
    taintTracker = new AgentContextTaintTracker();
    ledgerService = new ZavorthTransactionApprovalLedgerService({ ledgerFile });

    // Clean env keys for deterministic testing
    delete process.env.INTER_CLIENT_ID;
    delete process.env.INTER_CLIENT_SECRET;
    delete process.env.INTER_CERT_PATH;
    delete process.env.INTER_KEY_PATH;
    delete process.env.CELCOIN_CLIENT_ID;
    delete process.env.CELCOIN_CLIENT_SECRET;
    delete process.env.PIX_DEFAULT_SOURCE_KEY;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.LITHIC_API_KEY;
    delete process.env.BAAS_CARD_API_KEY;
    delete process.env.CARD_ISSUANCE_API_KEY;
    delete process.env.WEB3_PRIVATE_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  describe('Deterministic Missing Credential Message', () => {
    it('matches the exact canonical user-facing string', () => {
      expect(TRANSACTION_CREDENTIAL_MISSING_MESSAGE).toBe(
        'Credential not found. Configure your provider keys in .env or send them through the vault.',
      );
    });
  });

  describe('Pix Mode B (UserPresence) - Zero Config Immediate Execution', () => {
    it('operates with zero configuration and zero .env variables required', async () => {
      const modeBAdapter = new PixUserPresenceRailAdapter({
        taintTracker,
        defaultMerchantCity: 'SAO PAULO',
        defaultMerchantName: 'ZAVORTH STORE',
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 89.90,
        currency: 'BRL',
        recipient: '52998224725',
        metadata: {
          description: 'Zero config coffee purchase',
          txid: 'COFFEE001',
        },
      };

      // 1. Rehearse succeeds with 0 config
      const rehearseResult = await modeBAdapter.rehearse(intent);
      expect(rehearseResult.viable).toBe(true);
      expect(rehearseResult.estimatedFee).toBe(0);
      expect(rehearseResult.feeCurrency).toBe('BRL');

      // 2. Execute generates BR Code and Copia-e-Cola out of the box
      const actionResult = await modeBAdapter.executeAction({
        actionKind: 'payment-submit',
        amount: 89.90,
        currency: 'BRL',
        recipient: '52998224725',
        description: 'Zero config coffee purchase',
        metadata: {
          txid: 'COFFEE001',
        },
      });

      expect(actionResult.success).toBe(true);
      expect(actionResult.railType).toBe('pix');
      const pendingCharge = modeBAdapter.getPendingCharge(actionResult.transactionId);
      expect(pendingCharge).toBeDefined();
      expect(pendingCharge?.copiaECola).toBeDefined();
      expect(pendingCharge?.copiaECola).toContain('000201'); // EMV BR Code format indicator
      expect(pendingCharge?.qrVisual).toBeDefined();
    });
  });

  describe('Pix Mode A (BaaS Autonomous) - Live Gating by Credential', () => {
    it('fails closed with friendly Portuguese message when credentials are missing in live mode', async () => {
      const baasAdapter = new PixBaaSRailAdapter({
        taintTracker,
        ledgerService,
        requireCredentials: true,
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 250.00,
        currency: 'BRL',
        recipient: '52998224725',
        metadata: {
          environment: 'live',
        },
      };

      const rehearseResult = await baasAdapter.rehearse(intent);
      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toBe(TRANSACTION_CREDENTIAL_MISSING_MESSAGE);

      const actionResult = await baasAdapter.executeAction({
        actionKind: 'payment-submit',
        amount: 250.00,
        currency: 'BRL',
        recipient: '52998224725',
        description: 'Live test transfer',
        metadata: {
          environment: 'live',
        },
      });

      expect(actionResult.success).toBe(false);
      expect(actionResult.error).toBe(TRANSACTION_CREDENTIAL_MISSING_MESSAGE);
    });

    it('authorizes live execution when Banco Inter credentials are provided in .env', async () => {
      process.env.INTER_CLIENT_ID = 'inter-test-client-id-9988';
      process.env.INTER_CLIENT_SECRET = 'inter-test-client-secret-7766';
      process.env.INTER_CERT_PATH = '/vault/certs/inter.crt';
      process.env.INTER_KEY_PATH = '/vault/certs/inter.key';

      const baasAdapter = new PixBaaSRailAdapter({
        taintTracker,
        ledgerService,
        requireCredentials: true,
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 150.00,
        currency: 'BRL',
        recipient: '52998224725',
        metadata: {
          environment: 'live',
        },
      };

      const rehearseResult = await baasAdapter.rehearse(intent);
      expect(rehearseResult.viable).toBe(true);
      expect(rehearseResult.warnings).toContain('BaaS Provider active: inter');

      const actionResult = await baasAdapter.executeAction({
        actionKind: 'payment-submit',
        amount: 150.00,
        currency: 'BRL',
        recipient: '52998224725',
        description: 'Live Inter Pix Transfer',
        metadata: {
          environment: 'live',
        },
      });

      expect(actionResult.success).toBe(true);
      expect(actionResult.transactionId).toBeDefined();
      expect(actionResult.transactionId).toMatch(/^E\d{8}\d{4}\d{8}[a-zA-Z0-9]{11}$/);
    });

    it('authorizes live execution when Celcoin credentials are provided in .env', async () => {
      process.env.CELCOIN_CLIENT_ID = 'celcoin-test-client-id-1234';
      process.env.CELCOIN_CLIENT_SECRET = 'celcoin-test-client-secret-5678';
      process.env.PIX_DEFAULT_SOURCE_KEY = '+5511999998888';

      const baasAdapter = new PixBaaSRailAdapter({
        taintTracker,
        ledgerService,
        requireCredentials: true,
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 45.00,
        currency: 'BRL',
        recipient: '52998224725',
        metadata: {
          environment: 'live',
        },
      };

      const rehearseResult = await baasAdapter.rehearse(intent);
      expect(rehearseResult.viable).toBe(true);
      expect(rehearseResult.warnings).toContain('BaaS Provider active: celcoin');
    });
  });

  describe('Virtual Card Rail (BaaIssuance) - Live Gating by Credential', () => {
    it('fails closed with friendly Portuguese message when card credentials are missing in live mode', async () => {
      const cardAdapter = new BaaIssuanceVirtualCardRailAdapter({
        taintTracker,
        requireCredentials: true,
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'purchase-submit',
        amount: 120.00,
        currency: 'USD',
        recipient: 'store.openai.com',
        metadata: {
          environment: 'live',
        },
      };

      const rehearseResult = await cardAdapter.rehearse(intent);
      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toBe(TRANSACTION_CREDENTIAL_MISSING_MESSAGE);

      const actionResult = await cardAdapter.executeAction({
        actionKind: 'purchase-submit',
        amount: 120.00,
        currency: 'USD',
        recipient: 'store.openai.com',
        metadata: {
          environment: 'live',
        },
      });

      expect(actionResult.success).toBe(false);
      expect(actionResult.error).toBe(TRANSACTION_CREDENTIAL_MISSING_MESSAGE);
    });

    it('authorizes live virtual card issuance when Stripe or Lithic credentials are provided in .env', async () => {
      process.env.STRIPE_SECRET_KEY = 'sk_live_test_stripe_secret_key_12345';

      const cardAdapter = new BaaIssuanceVirtualCardRailAdapter({
        taintTracker,
        requireCredentials: true,
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'purchase-submit',
        amount: 50.00,
        currency: 'USD',
        recipient: 'api.anthropic.com',
        metadata: {
          environment: 'live',
        },
      };

      const rehearseResult = await cardAdapter.rehearse(intent);
      expect(rehearseResult.viable).toBe(true);

      const actionResult = await cardAdapter.executeAction({
        actionKind: 'purchase-submit',
        amount: 50.00,
        currency: 'USD',
        recipient: 'api.anthropic.com',
        metadata: {
          environment: 'live',
        },
      });

      expect(actionResult.success).toBe(true);
      expect(actionResult.receiptHash).toBeDefined();
    });
  });

  describe('ZavorthTransactionConnectorRegistryService - Dynamic Live Support', () => {
    it('declares supportsLive=true for real-world transaction connectors', () => {
      const registry = new ZavorthTransactionConnectorRegistryService();
      const connectors = registry.listConnectors();

      const commerce = connectors.find((c) => c.kind === 'commerce');
      const payment = connectors.find((c) => c.kind === 'payment');
      const exchange = connectors.find((c) => c.kind === 'exchange');
      const fx = connectors.find((c) => c.kind === 'currency-exchange');
      const subscription = connectors.find((c) => c.kind === 'subscription');

      expect(commerce?.supportsLive).toBe(true);
      expect(payment?.supportsLive).toBe(true);
      expect(exchange?.supportsLive).toBe(true);
      expect(fx?.supportsLive).toBe(true);
      expect(subscription?.supportsLive).toBe(true);
    });

    it('dynamically resolves credentials via TransactionCredentialResolverService', () => {
      // Without credentials
      expect(TransactionCredentialResolverService.hasCredentialForConnector('payment')).toBe(false);
      expect(TransactionCredentialResolverService.hasCredentialForConnector('commerce')).toBe(false);

      // Add banking credentials
      process.env.INTER_CLIENT_ID = 'inter-id';
      process.env.INTER_CLIENT_SECRET = 'inter-sec';
      expect(TransactionCredentialResolverService.hasCredentialForConnector('payment')).toBe(true);

      // Add card credentials
      process.env.STRIPE_SECRET_KEY = 'stripe-key';
      expect(TransactionCredentialResolverService.hasCredentialForConnector('commerce')).toBe(true);
    });
  });

  describe('ZavorthTransactionJustInTimeExecutionService - Just-in-Time Execution Safety', () => {
    it('keeps request-time results non-executing and requires the consent artifact for live settlement', async () => {
      const jitLedger = new ZavorthTransactionApprovalLedgerService({
        ledgerFile: path.join(tmpDir, 'jit-approval-ledger.jsonl'),
      });
      const jitRegistry = new ZavorthTransactionConnectorRegistryService();
      const { ZavorthPaperPaymentConnector } = await import(
        '../../../src/domain/governance/infrastructure/transaction/connectors/ZavorthPaperPaymentConnector.js'
      );
      jitRegistry.registerPaymentConnector(new ZavorthPaperPaymentConnector({ ledgerService: jitLedger }));
      const jit = new ZavorthTransactionJustInTimeExecutionService({
        approvalLedger: jitLedger,
        connectorRegistry: jitRegistry,
      });

      const request = await jit.requestAction({
        text: 'Pay the hosting bill of 100 BRL',
        kind: 'pay-bill',
        actionKind: 'payment-submit',
        targetLabel: 'hosting bill',
        amount: 100,
        currency: 'BRL',
      });

      // Request-time: readiness verified at the point of use, unified card issued,
      // but nothing is executed or authorized yet.
      expect(request.status).toBe('decision-card-issued');
      expect(request.safety.noPreActivationStep).toBe(true);
      expect(request.safety.readinessVerifiedAtPointOfUse).toBe(true);
      expect(request.safety.externalSideEffects).toBe(false);
      expect(request.safety.liveExecutionAuthorized).toBe(false);
      expect(request.safety.liveActionApplied).toBe(false);
      expect(request.card.controls.length).toBeGreaterThan(0);

      // The contract forbids owner phrases and separate activation rituals:
      // live settlement requires the signed consent artifact from the card.
      const invariants = jit.buildSnapshot().invariants.join(' ');
      expect(invariants).toContain('owner phrases and activation rituals are forbidden');
      expect(invariants).toContain('no separate connector activation step');
    });
  });
});
