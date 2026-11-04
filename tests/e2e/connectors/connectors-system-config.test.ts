/**
 * E2E Test: system_config connector management
 * 
 * Tests the system_config tool with connector subsystem
 * Uses action=configure with subsystemId=connectors and change payload
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { SystemConfigTool } from '../../../src/domain/ecosystem/tools/SystemConfigTool.js';
import { SubsystemRegistry } from '../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { getUnifiedApprovalHarness } from '../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { ConnectorPluginManager } from '../../../src/core/ConnectorPluginManager.js';
import { loadYamlFile } from '../../../src/shared/config/index.js';
import { getGlobalUserCredentialVault } from '../../../src/domain/security/vault/UserCredentialVaultService.js';
import { getConnectorRegistry } from '../../../src/core/ConnectorRegistry.js';
import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { initializeConnectorRegistry } from '../../../src/core/ConnectorRegistryWrapper.js';
// createDefaultSubsystemRegistry imported dynamically in beforeAll
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, '..', '..', '..');

describe('system_config connector subsystem', () => {
  let configTool: SystemConfigTool;
  let pluginManager: ConnectorPluginManager;

  beforeAll(async () => {
    // Set project root for config resolution
    process.env.ZAVORTH_PROJECT_ROOT = PROJECT_ROOT;
    
    const userConfig = await loadYamlFile<{ connectors: Record<string, any> }>(join(PROJECT_ROOT, 'config', 'connectors.yaml')) ?? { connectors: {} };
    const vault = getGlobalUserCredentialVault();
    const registry = getConnectorRegistry();
    
    const pluginManagerInstance = new ConnectorPluginManager(userConfig, vault, registry);
    await pluginManagerInstance.initialize();
    pluginManager = pluginManagerInstance;
    
    const { createDefaultSubsystemRegistry } = await import(join(PROJECT_ROOT, 'src', 'domain', 'governance', 'infrastructure', 'self-modification', 'createDefaultSubsystemRegistry.js'));
    const defaultRegistry = createDefaultSubsystemRegistry();
    
    const harness = getUnifiedApprovalHarness();
    
    await initializeConnectorRegistry(PROJECT_ROOT);
    
    const configToolInstance = new SystemConfigTool({
      registry: defaultRegistry,
      harness,
      lifecycleBus: harness.getLifecycleBus?.() ?? null,
      approvalQueue: harness.getQueueService?.() ?? null,
    });
    configTool = configToolInstance;
  });

  afterAll(async () => {
    await pluginManager?.shutdown();
  });

  describe('system_config connector enable', () => {
    it('should enable a disabled connector', async () => {
      // First disable using configure action
      const disableResult = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'disable',
          connectorId: 'upi',
        },
      });
      const disableParsed = JSON.parse(disableResult);
      expect(disableParsed.status).toBe('applied');
      
      // Then enable using configure action
      const enableResult = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'enable',
          connectorId: 'upi',
        },
      });
      const enableParsed = JSON.parse(enableResult);
      expect(enableParsed.status).toBe('applied');
      expect(enableParsed.result.message).toContain('enabled');
    });

    it('should enable with config', async () => {
      const result = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'enable',
          connectorId: 'fednow',
          config: {
            participantId: 'test-participant',
            routingNumber: '123456789',
          },
        },
      });
      const parsed = JSON.parse(result);
      expect(parsed.status).toBe('applied');
    });

    it('should reject enabling unknown connector', async () => {
      const result = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'enable',
          connectorId: 'unknown-connector',
        },
      });
      const parsed = JSON.parse(result);
      expect(parsed.status).toBe('invalid');
      expect(parsed.errors).toBeDefined();
    });
  });

  describe('system_config connector disable', () => {
    it('should disable an enabled connector', async () => {
      // First enable
      await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'enable',
          connectorId: 'sepa-instant',
        },
      });
      
      // Then disable
      const result = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'disable',
          connectorId: 'sepa-instant',
        },
      });
      const parsed = JSON.parse(result);
      expect(parsed.status).toBe('applied');
      expect(parsed.result.message).toContain('disabled');
    });
  });

  describe('system_config connector configure', () => {
    it('should update connector config', async () => {
      const result = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'configure',
          connectorId: 'stripe',
          config: {
            apiVersion: '2024-06-20',
          },
        },
      });
      const parsed = JSON.parse(result);
      expect(parsed.status).toBe('applied');
      expect(parsed.result.message).toContain('configured');
    });

    it('should reject configure without config', async () => {
      const result = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'configure',
          connectorId: 'stripe',
        },
      });
      const parsed = JSON.parse(result);
      expect(parsed.status).toBe('invalid');
      expect(parsed.errors).toBeDefined();
    });
  });

  describe('system_config connector doctor', () => {
    it('should run health check on specific connector', async () => {
      const result = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'doctor',
          connectorId: 'pix',
        },
      });
      const parsed = JSON.parse(result);
      expect(parsed.status).toBe('applied');
      expect(parsed.result.connectorId).toBe('pix');
      expect(typeof parsed.result.healthy).toBe('boolean');
    });

    it('should run health check on all connectors', async () => {
      const result = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'doctor',
        },
      });
      const parsed = JSON.parse(result);
      expect(parsed.status).toBe('applied');
      expect(parsed.result.connectors).toBeDefined();
    });
  });
});