/**
 * E2E Test: CLI Connector Commands
 * 
 * Tests the CLI connector commands: list, enable, disable, doctor, config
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

describe('Connector CLI Commands', () => {
  let pluginManager: ConnectorPluginManager;
  let registry: ZavorthTransactionConnectorRegistryService;
  let vault: ReturnType<typeof getGlobalUserCredentialVault>;

  beforeAll(async () => {
    const userConfig = await loadYamlFile<{ connectors: Record<string, any> }>(join(PROJECT_ROOT, 'config', 'connectors.yaml')) ?? { connectors: {} };
    
    vault = getGlobalUserCredentialVault();
    registry = new ZavorthTransactionConnectorRegistryService();
    
    pluginManager = new ConnectorPluginManager(userConfig, vault, registry);
    await pluginManager.initialize();
    
    await initializeConnectorRegistry(PROJECT_ROOT);
  });

  afterAll(async () => {
    await pluginManager?.shutdown();
  });

  describe('connectors list', () => {
    it('should list all configured connectors', () => {
      const connectors = pluginManager.listConnectors();
      expect(Array.isArray(connectors)).toBe(true);
      expect(connectors.length).toBeGreaterThan(0);
      
      const connectorIds = connectors.map(c => c.id);
      expect(connectorIds).toContain('pix');
      expect(connectorIds).toContain('stripe');
      expect(connectorIds).toContain('openbanking');
      expect(connectorIds).toContain('sendgrid');
      expect(connectorIds).toContain('aws-ses');
      expect(connectorIds).toContain('auth0');
      expect(connectorIds).toContain('keycloak');
      expect(connectorIds).toContain('mercadopago');
      expect(connectorIds).toContain('upi');
      expect(connectorIds).toContain('fednow');
      expect(connectorIds).toContain('sepa-instant');
      expect(connectorIds).toContain('codi');
    });

    it('should show correct connector metadata', () => {
      const pix = pluginManager.getConnector('pix');
      expect(pix).toBeDefined();
      expect(pix?.id).toBe('pix');
      expect(pix?.capabilities).toContain('payment');
      expect(pix?.capabilities).toContain('refund');
      expect(pix?.capabilities).toContain('webhook');
      expect(pix?.capabilities).toContain('emv_qrcode');
      expect(pix?.isNative).toBe(true);
      expect(pix?.healthy).toBe(true);
    });
  });

  describe('connectors enable/disable', () => {
    it('should enable a disabled connector', async () => {
      await pluginManager.disable('upi');
      expect(pluginManager.getConnector('upi')).toBeUndefined();
      
      await pluginManager.enable('upi');
      const upi = pluginManager.getConnector('upi');
      expect(upi).toBeDefined();
      expect(upi?.healthy).toBe(true);
    });

    it('should disable an enabled connector', async () => {
      await pluginManager.disable('fednow');
      const fednow = pluginManager.getConnector('fednow');
      expect(fednow).toBeUndefined();
    });

    it('should reject enabling unknown connector', async () => {
      await expect(pluginManager.enable('unknown-connector')).rejects.toThrow('not in user config');
    });
  });

  describe('connectors config', () => {
    it('should show current config for a connector', async () => {
      const stripe = pluginManager.getConnector('stripe');
      expect(stripe).toBeDefined();
      expect(stripe?.config).toBeDefined();
    });

    it('should update connector config', async () => {
      await pluginManager.configure('stripe', { apiVersion: '2024-06-20' });
      const stripe = pluginManager.getConnector('stripe');
      expect(stripe?.config.apiVersion).toBe('2024-06-20');
    });
  });

  describe('connectors doctor', () => {
    it('should run health check on specific connector', async () => {
      const health = await pluginManager.getHealth('pix');
      expect(health).toBeDefined();
      expect(typeof health?.healthy).toBe('boolean');
    });

    it('should run health check on all connectors', async () => {
      const results = await pluginManager.checkAllHealth();
      expect(results instanceof Map).toBe(true);
      expect(results.size).toBeGreaterThan(0);
      
      for (const [id, health] of results) {
        expect(typeof health.healthy).toBe('boolean');
        expect(health.lastCheck).toBeDefined();
      }
    });
  });
});