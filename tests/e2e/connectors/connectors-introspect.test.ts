/**
 * E2E Test: system_introspect connector category
 * 
 * Tests the system_introspect tool with connector category
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { SystemIntrospectTool } from '../../../src/domain/ecosystem/tools/SystemIntrospectTool.js';
import { SystemIntrospectionService } from '../../../src/domain/observability/introspection/SystemIntrospectionService.js';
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

describe('system_introspect connector category', () => {
  let introspectTool: SystemIntrospectTool;
  let pluginManager: ConnectorPluginManager | null = null;

  beforeAll(async () => {
    const userConfig = await loadYamlFile<{ connectors: Record<string, any> }>(join(PROJECT_ROOT, 'config', 'connectors.yaml')) ?? { connectors: {} };
    const vault = getGlobalUserCredentialVault();
    const registry = getConnectorRegistry();
    
    const pluginManagerInstance = new ConnectorPluginManager(userConfig, vault, registry);
    await pluginManagerInstance.initialize();
    pluginManager = pluginManagerInstance;
    
    await initializeConnectorRegistry(PROJECT_ROOT);
    
    // Create a SystemIntrospectionService with the project root
    const introspectionService = new SystemIntrospectionService({ projectRoot: PROJECT_ROOT });
    introspectTool = new SystemIntrospectTool(introspectionService);
  });

  afterAll(async () => {
    await pluginManager?.shutdown();
  });

  it('should return connector resources when filtering by category', async () => {
    const result = await introspectTool.execute({
      category: 'connector',
      includeSchemas: true,
    });
    
    const view = JSON.parse(result);
    expect(view).toBeDefined();
    expect(view.resources).toBeDefined();
    expect(Array.isArray(view.resources)).toBe(true);
    
    const connectors = view.resources.filter((r: any) => r.category === 'connector');
    expect(connectors.length).toBeGreaterThan(0);
    
    const connectorIds = connectors.map((r: any) => r.id);
    expect(connectorIds).toContain('connector:pix');
    expect(connectorIds).toContain('connector:stripe');
    expect(connectorIds).toContain('connector:openbanking');
    expect(connectorIds).toContain('connector:sendgrid');
    expect(connectorIds).toContain('connector:aws-ses');
    expect(connectorIds).toContain('connector:auth0');
    expect(connectorIds).toContain('connector:keycloak');
    expect(connectorIds).toContain('connector:mercadopago');
    expect(connectorIds).toContain('connector:upi');
    expect(connectorIds).toContain('connector:fednow');
    expect(connectorIds).toContain('connector:sepa-instant');
    expect(connectorIds).toContain('connector:codi');
  }, 30000);

  it('should include native and plugin connector types', async () => {
    const result = await introspectTool.execute({
      category: 'connector',
      includeSchemas: false,
    });
    
    const view = JSON.parse(result);
    const connectors = view.resources.filter((r: any) => r.category === 'connector');
    
    const nativeConnectors = connectors.filter((c: any) => c.metadata?.isNative === true);
    const pluginConnectors = connectors.filter((c: any) => c.metadata?.isNative === false);
    
    expect(nativeConnectors.length).toBeGreaterThan(0);
    expect(nativeConnectors.some(c => c.id === 'connector:pix')).toBe(true);
    expect(nativeConnectors.some(c => c.id === 'connector:stripe')).toBe(true);
    expect(nativeConnectors.some(c => c.id === 'connector:openbanking')).toBe(true);
  });

  it('should include connector capabilities in metadata', async () => {
    const result = await introspectTool.execute({
      category: 'connector',
      targetId: 'connector:pix',
      includeSchemas: true,
    });
    
    const view = JSON.parse(result);
    const pix = view.resources.find((r: any) => r.id === 'connector:pix');
    
    expect(pix).toBeDefined();
    expect(pix.metadata).toBeDefined();
    expect(pix.metadata.capabilities).toBeDefined();
    expect(Array.isArray(pix.metadata.capabilities)).toBe(true);
    expect(pix.metadata.capabilities).toContain('payment');
    expect(pix.metadata.capabilities).toContain('refund');
    expect(pix.metadata.capabilities).toContain('webhook');
    expect(pix.metadata.capabilities).toContain('emv_qrcode');
    expect(pix.metadata.isNative).toBe(true);
    expect(pix.metadata.nativeConnectorId).toBe('pix');
  });

  it('should include priority and allowedContexts in metadata', async () => {
    const result = await introspectTool.execute({
      category: 'connector',
      targetId: 'connector:stripe',
      includeSchemas: true,
    });
    
    const view = JSON.parse(result);
    const stripe = view.resources.find((r: any) => r.id === 'connector:stripe');
    
    expect(stripe).toBeDefined();
    expect(stripe.metadata.priority).toBeDefined();
    expect(typeof stripe.metadata.priority).toBe('number');
    expect(stripe.metadata.allowedContexts).toBeDefined();
    expect(Array.isArray(stripe.metadata.allowedContexts)).toBe(true);
  });

  it('should filter by readiness state', async () => {
    const result = await introspectTool.execute({
      category: 'connector',
      state: 'operational',
    });
    
    const view = JSON.parse(result);
    const connectors = view.resources.filter((r: any) => r.category === 'connector');
    
    for (const connector of connectors) {
      expect(connector.readiness).toBe('operational');
    }
  });
});