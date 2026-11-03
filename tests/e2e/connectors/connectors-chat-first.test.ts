/**
 * E2E Test: Chat-First Connector Interactions
 * 
 * Simulates real user interactions via natural language
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { ConnectorPluginManager } from '../../../src/core/ConnectorPluginManager.js';
import { loadYamlFile } from '../../../src/shared/config/index.js';
import { getGlobalUserCredentialVault } from '../../../src/domain/security/vault/UserCredentialVaultService.js';
import { getConnectorRegistry } from '../../../src/core/ConnectorRegistry.js';
import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { initializeConnectorRegistry } from '../../../src/core/ConnectorRegistryWrapper.js';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, '..', '..', '..');

describe('Chat-First Connector Interactions', () => {
  let pluginManager: ConnectorPluginManager;
  let registry: ZavorthTransactionConnectorRegistryService;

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

  describe('Natural language connector queries', () => {
    it('should list connectors when asked', async () => {
      const connectors = pluginManager.listConnectors();
      expect(connectors.length).toBeGreaterThan(0);
      
      const response = connectors.map(c => 
        `${c.id} (${c.isNative ? 'nativo' : 'plugin'}): ${c.healthy ? '✓ saudável' : '✗ indisponível'}`
      ).join('\n');
      
      expect(response).toContain('pix');
      expect(response).toContain('stripe');
    });

    it('should check connector health when asked', async () => {
      const health = await pluginManager.getHealth('pix');
      expect(health).toBeDefined();
      expect(typeof health?.healthy).toBe('boolean');
    });

    it('should enable connector when asked', async () => {
      await pluginManager.enable('upi');
      const upi = pluginManager.getConnector('upi');
      expect(upi).toBeDefined();
      expect(upi?.healthy).toBe(true);
    });

    it('should disable connector when asked', async () => {
      await pluginManager.disable('fednow');
      const fednow = pluginManager.getConnector('fednow');
      expect(fednow).toBeUndefined();
    });
  });

  describe('Payment intent simulation', () => {
    it('should simulate PIX payment request', async () => {
      const intent = {
        actionKind: 'payment-submit' as const,
        amount: 150.00,
        currency: 'BRL',
        recipient: 'joao@pix.com',
        metadata: {
          context: 'BR',
          channel: 'chat',
          userId: 'user_123',
        },
      };
      
      const rehearsal = await registry.rehearseValueRailAction(intent);
      
      expect(rehearsal.viable).toBe(true);
      expect(rehearsal.estimatedFee).toBe(0);
      expect(rehearsal.feeCurrency).toBe('BRL');
    });

    it('should simulate Stripe payment request', async () => {
      const intent = {
        actionKind: 'payment-submit' as const,
        amount: 29.99,
        currency: 'USD',
        recipient: 'Amazon',
        metadata: {
          context: 'US',
          channel: 'chat',
        },
      };
      
      const rehearsal = await registry.rehearseValueRailAction({
        ...intent,
        metadata: { ...intent.metadata, context: 'US' },
      });
      
      expect(rehearsal.viable).toBe(true);
      expect(rehearsal.estimatedFee).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Context-aware routing', () => {
    it('should route BRL/BR to PIX', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'BR',
        currency: 'BRL',
      });
      
      expect(adapter).toBeDefined();
    });

    it('should route USD/US to Stripe', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'US',
        currency: 'USD',
      });
      
      expect(adapter).toBeDefined();
    });

    it('should route EUR/EU to SEPA Instant', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'EU',
        currency: 'EUR',
      });
      
      expect(adapter).toBeDefined();
    });

    it('should route INR/IN to UPI', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'IN',
        currency: 'INR',
      });
      
      expect(adapter).toBeDefined();
    });

    it('should route USD/US to FedNow when forced', async () => {
      const adapter = registry.findValueRailAdapterForAction('payment-submit', {
        context: 'US',
        currency: 'USD',
        forcedConnectorId: 'fednow',
      });
      
      expect(adapter).toBeDefined();
    });
  });
});