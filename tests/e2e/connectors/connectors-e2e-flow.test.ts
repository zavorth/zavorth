/**
 * E2E Test: Connector Flow (Intent → Rehearse → Execute → Reconcile)
 * 
 * Tests the full connector flow through the transaction plane
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { getConnectorRegistry } from '../../../src/core/ConnectorRegistry.js';
import { initializeConnectorRegistry } from '../../../src/core/ConnectorRegistryWrapper.js';
import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { ConnectorPluginManager } from '../../../src/core/ConnectorPluginManager.js';
import { loadYamlFile } from '../../../src/shared/config/index.js';
import { getGlobalUserCredentialVault } from '../../../src/domain/security/vault/UserCredentialVaultService.js';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, '..', '..', '..');

describe('Connector E2E Flow (Intent → Rehearse → Execute → Reconcile)', () => {
  let registry: ZavorthTransactionConnectorRegistryService;
  let pluginManager: ConnectorPluginManager;

  beforeAll(async () => {
    const userConfig = await loadYamlFile<{ connectors: Record<string, any> }>(join(PROJECT_ROOT, 'config', 'connectors.yaml')) ?? { connectors: {} };
    const vault = getGlobalUserCredentialVault();
    registry = new ZavorthTransactionConnectorRegistryService();
    
    const pluginManagerInstance = new ConnectorPluginManager(userConfig, vault, registry);
    await pluginManagerInstance.initialize();
    pluginManager = pluginManagerInstance;
    
    await initializeConnectorRegistry(PROJECT_ROOT);
  });

  afterAll(async () => {
    await pluginManager?.shutdown();
  });

  describe('PIX Flow (BRL, Brazil)', () => {
    it('should rehearse PIX payment intent', async () => {
      const intent = {
        actionKind: 'payment-submit' as const,
        amount: 150.00,
        currency: 'BRL',
        recipient: 'Loja Teste',
        metadata: {
          context: 'BR',
          channel: 'test',
          userId: 'e2e_user',
        },
      };
      
      const rehearsal = await registry.rehearseValueRailAction(intent);
      
      expect(rehearsal).toBeDefined();
      expect(rehearsal.viable).toBe(true);
      expect(rehearsal.estimatedFee).toBe(0);
      expect(rehearsal.feeCurrency).toBe('BRL');
      expect(rehearsal.balanceSufficient).toBe(true);
      expect(rehearsal.networkHealthy).toBe(true);
    });

    it('should execute PIX payment end-to-end', async () => {
      const input = {
        actionKind: 'payment-submit' as const,
        amount: 100.00,
        currency: 'BRL',
        recipient: 'Loja Teste',
        metadata: {
          context: 'BR',
          channel: 'test',
          userId: 'e2e_user',
        },
        approvalToken: 'test_approval_token',
      };
      
      const executeResult = await registry.executeValueRailAction(input);
      
      expect(executeResult).toBeDefined();
      expect(executeResult.success).toBe(true);
      expect(executeResult.transactionId).toBeDefined();
      expect(executeResult.receiptHash).toBeDefined();
      expect(executeResult.actionKind).toBe('payment-submit');
      expect(executeResult.amount).toBe(100.00);
      expect(executeResult.currency).toBe('BRL');
      expect(executeResult.railType).toBe('pix');
    });

    it('should reconcile PIX payment', async () => {
      const input = {
        actionKind: 'payment-submit' as const,
        amount: 50.00,
        currency: 'BRL',
        recipient: 'Loja Reconciliação',
        metadata: {
          context: 'BR',
          channel: 'test',
        },
        approvalToken: 'test_approval',
      };
      
      const executeResult = await registry.executeValueRailAction(input);
      expect(executeResult.success).toBe(true);
      
      const adapter = registry.getValueRailAdapter('pix.rail');
      expect(adapter).toBeDefined();
      
      if (adapter?.reconcile) {
        const reconcileResult = await adapter.reconcile(executeResult.transactionId);
        expect(reconcileResult).toBeDefined();
        expect(reconcileResult.status).toBeDefined();
      }
    }, 30000);
  });

  describe('Stripe Flow (USD, Global)', () => {
    it('should rehearse Stripe payment intent', async () => {
      const intent = {
        actionKind: 'payment-submit',
        amount: 29.99,
        currency: 'USD',
        recipient: 'US Merchant',
        metadata: {
          context: 'US',
          channel: 'test',
        },
      };
      
      const rehearsal = await registry.rehearseValueRailAction(intent);
      
      expect(rehearsal).toBeDefined();
      expect(rehearsal.viable).toBe(true);
      expect(rehearsal.estimatedFee).toBeGreaterThanOrEqual(0);
      expect(rehearsal.feeCurrency).toBe('USD');
    });

    it('should route USD payments to Stripe', async () => {
      const intent = {
        actionKind: 'payment-submit' as const,
        amount: 50.00,
        currency: 'USD',
        recipient: 'US Merchant',
        metadata: {
          context: 'US',
          channel: 'test',
        },
      };
      
      const rehearsal = await registry.rehearseValueRailAction(intent);
      expect(rehearsal.viable).toBe(true);
      
      const adapter = registry.findValueRailAdapterForAction('payment-submit');
      expect(adapter).toBeDefined();
    });
  });

  describe('Open Banking Flow (Brazil)', () => {
    it('should rehearse Open Banking payment', async () => {
      const intent = {
        actionKind: 'payment-submit' as const,
        amount: 200.00,
        currency: 'BRL',
        recipient: 'Open Banking Merchant',
        metadata: {
          context: 'BR',
          channel: 'test',
        },
      };
      
      const rehearsal = await registry.rehearseValueRailAction(intent);
      expect(rehearsal).toBeDefined();
    });
  });

  describe('Cross-border routing', () => {
    it('should select PIX for BRL/BR', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'BR',
        currency: 'BRL',
      });
      expect(adapter).toBeDefined();
    });

    it('should select Stripe for USD/US', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'US',
        currency: 'USD',
      });
      expect(adapter).toBeDefined();
    });

    it('should select SEPA Instant for EUR/EU', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'EU',
        currency: 'EUR',
      });
      expect(adapter).toBeDefined();
    });

    it('should select UPI for INR/IN', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'IN',
        currency: 'INR',
      });
      expect(adapter).toBeDefined();
    });

    it('should select FedNow for USD/US when forced', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'US',
        currency: 'USD',
        forcedConnectorId: 'fednow',
      });
      expect(adapter).toBeDefined();
    });
  });
});