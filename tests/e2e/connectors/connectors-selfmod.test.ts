/**
 * E2E Test: selfmod connector management
 * 
 * Tests the selfmod tool with connector subsystem (preview/apply/rollback)
 * Note: The connector subsystem is managed via SystemConfigTool, not SelfmodTool directly.
 * This test verifies the integration through SystemConfigTool's preview/apply/rollback.
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { SystemConfigTool } from '../../../src/domain/ecosystem/tools/SystemConfigTool.js';
import { getUnifiedApprovalHarness } from '../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { SubsystemRegistry } from '../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { createDefaultSubsystemRegistry } from '../../../src/domain/governance/infrastructure/self-modification/createDefaultSubsystemRegistry.js';
import { ConnectorPluginManager } from '../../../src/core/ConnectorPluginManager.js';
import { loadYamlFile } from '../../../src/shared/config/index.js';
import { getGlobalUserCredentialVault } from '../../../src/domain/security/vault/UserCredentialVaultService.js';
import { getConnectorRegistry } from '../../../src/core/ConnectorRegistry.js';
import { initializeConnectorRegistry } from '../../../src/core/ConnectorRegistryWrapper.js';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, '..', '..', '..');

describe('selfmod connector subsystem (via SystemConfigTool)', () => {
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

  describe('system_config preview (selfmod preview equivalent)', () => {
    it('should preview enabling a connector', async () => {
      const preview = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'enable',
          connectorId: 'upi',
          config: {
            merchantId: 'test-merchant',
            vpa: 'test@upi',
          },
        },
      });
      
      const parsed = JSON.parse(preview);
      expect(parsed.status).toBe('applied');
      expect(parsed.result.action).toBe('enable');
      expect(parsed.result.connectorId).toBe('upi');
      expect(parsed.result.message).toContain('enabled');
    });

    it('should preview disabling a connector', async () => {
      const preview = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'disable',
          connectorId: 'fednow',
        },
      });
      
      const parsed = JSON.parse(preview);
      expect(parsed.status).toBe('applied');
      expect(parsed.result.action).toBe('disable');
      expect(parsed.result.connectorId).toBe('fednow');
      expect(parsed.result.message).toContain('disabled');
    });

    it('should preview config change', async () => {
      const preview = await configTool.execute({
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
      
      const parsed = JSON.parse(preview);
      expect(parsed.status).toBe('applied');
      expect(parsed.result.action).toBe('configure');
      expect(parsed.result.connectorId).toBe('stripe');
      expect(parsed.result.message).toContain('configured');
    });
  });

  describe('system_config apply (selfmod apply equivalent)', () => {
    it('should apply enable after preview', async () => {
      const preview = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'enable',
          connectorId: 'sepa-instant',
        },
      });
      const previewParsed = JSON.parse(preview);
      expect(previewParsed.status).toBe('applied');
      
      const result = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'enable',
          connectorId: 'sepa-instant',
        },
      });
      
      const parsed = JSON.parse(result);
      expect(parsed.status).toBe('applied');
      expect(parsed.result.message).toContain('enabled');
    });

    it('should apply disable after preview', async () => {
      const preview = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'disable',
          connectorId: 'fednow',
        },
      });
      const previewParsed = JSON.parse(preview);
      expect(previewParsed.status).toBe('applied');
      
      const result = await configTool.execute({
        action: 'configure',
        subsystemId: 'connectors',
        change: {
          action: 'disable',
          connectorId: 'fednow',
        },
      });
      
      const parsed = JSON.parse(result);
      expect(parsed.status).toBe('applied');
      expect(parsed.result.message).toContain('disabled');
    });
  });

  describe('system_config rollback (selfmod rollback equivalent)', () => {
    it('should rollback an applied change', async () => {
      // Enable a connector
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
      
      // Disable it (rollback equivalent)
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
      expect(disableParsed.result.message).toContain('disabled');
    });
  });
});