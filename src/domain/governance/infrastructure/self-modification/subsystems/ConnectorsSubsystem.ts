/**
 * Connectors Subsystem
 * 
 * Exposes connector management to meta-tools (system_config, system_introspect, selfmod, knowledge).
 * Allows: list, enable/disable, configure, doctor, health check via unified approval harness.
 */

import type { SelfConfigSubsystem, SelfConfigDescription, SelfConfigValidation } from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { ConnectorPluginManager } from '../../../../../core/ConnectorPluginManager.js';
import { loadYamlFile, loadYamlFileSync } from '../../../../../shared/config/index.js';
import { getGlobalUserCredentialVault } from '../../../../../domain/security/vault/UserCredentialVaultService.js';
import { getConnectorRegistry } from '../../../../../core/ConnectorRegistry.js';

export class ConnectorsSubsystem implements SelfConfigSubsystem {
  public readonly id = 'connectors';
  public readonly sensitivity: SelfConfigSensitivity = 'normal';

  private pluginManager: ConnectorPluginManager | null = null;
  private userConfig: { connectors: Record<string, any> } | null = null;

  constructor() {
    // Load config synchronously in constructor so it's available for validation
    this.userConfig = loadYamlFileSync<{ connectors: Record<string, any> }>('config/connectors.yaml') ?? { connectors: {} };
  }

  private async ensureInitialized(): Promise<void> {
    if (this.pluginManager) return;

    // Config already loaded in constructor, but reload async for consistency
    this.userConfig = await loadYamlFile<{ connectors: Record<string, any> }>('config/connectors.yaml') ?? this.userConfig ?? { connectors: {} };
    
    const vault = getGlobalUserCredentialVault();
    const registry = getConnectorRegistry();
    
    this.pluginManager = new ConnectorPluginManager(
      this.userConfig,
      vault,
      registry
    );
    
    await this.pluginManager.initialize();
  }

  describe(): SelfConfigDescription {
    const connectors = this.pluginManager?.listConnectors() ?? [];
    const config = this.userConfig?.connectors ?? {};

    return {
      summary: `Manages ${Object.keys(config).length} connectors (${connectors.filter(c => c.isNative).length} native, ${connectors.filter(c => !c.isNative).length} plugin)`,
      state: {
        connectors: Object.fromEntries(
          Object.entries(config).map(([id, cfg]) => [
            id,
            {
              enabled: cfg.enabled,
              priority: cfg.priority,
              type: cfg.type ?? (id in this.getNativeRailTypes() ? 'native' : 'plugin'),
              allowedActions: cfg.allowedActions ?? [],
              allowedContexts: cfg.allowedContexts ?? [],
              healthy: connectors.find(c => c.id === id)?.healthy ?? false,
            }
          ])
        ),
      },
      changeSchema: {
        type: 'object',
        properties: {
          action: { 
            type: 'string', 
            enum: ['enable', 'disable', 'configure', 'doctor'],
            description: 'Action to perform on connector'
          },
          connectorId: { 
            type: 'string', 
            description: 'Connector ID (e.g., pix, stripe, sendgrid)' 
          },
          config: { 
            type: 'object', 
            description: 'Configuration object (for enable/configure)' 
          },
        },
        required: ['action', 'connectorId'],
      },
    };
  }

  private getNativeRailTypes(): Record<string, string> {
    return {
      pix: 'pix',
      stripe: 'card',
      openbanking: 'bank',
      upi: 'pix',
      fednow: 'bank',
      'sepa-instant': 'bank',
      codi: 'bank',
      mercadopago: 'card',
      sendgrid: 'webhook',
      'aws-ses': 'webhook',
      auth0: 'webhook',
      keycloak: 'webhook',
    };
  }

  validate(change: Record<string, unknown>): SelfConfigValidation {
    const action = change.action as string;
    const connectorId = change.connectorId as string | undefined;
    const config = change.config as Record<string, unknown> | undefined;

    if (!action || !['enable', 'disable', 'configure', 'doctor'].includes(action)) {
      return { ok: false, errors: ['action must be one of: enable, disable, configure, doctor'] };
    }
    
    // doctor action can run without connectorId (checks all connectors)
    if (action !== 'doctor' && !connectorId) {
      return { ok: false, errors: ['connectorId is required'] };
    }
    
    if (connectorId && !this.userConfig?.connectors[connectorId]) {
      return { ok: false, errors: [`Connector "${connectorId}" not found in config`] };
    }
    
    if (action === 'configure' && !config) {
      return { ok: false, errors: ['config object is required for configure'] };
    }
    
    if ((action === 'enable' || action === 'configure') && config && Object.keys(config).length === 0) {
      return { ok: false, errors: ['config object is required for enable/configure'] };
    }
    return { ok: true };
  }

  async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    await this.ensureInitialized();
    
    const action = change.action as 'enable' | 'disable' | 'configure' | 'doctor';
    const connectorId = change.connectorId as string;
    const config = change.config as Record<string, unknown> | undefined;

    switch (action) {
      case 'enable':
        await this.pluginManager!.enable(connectorId, config);
        return { ok: true, action: 'enable', connectorId, message: `Connector ${connectorId} enabled` };

      case 'disable':
        await this.pluginManager!.disable(connectorId);
        return { ok: true, action: 'disable', connectorId, message: `Connector ${connectorId} disabled` };

      case 'configure':
        await this.pluginManager!.configure(connectorId, config!);
        return { ok: true, action: 'configure', connectorId, message: `Connector ${connectorId} configured` };

      case 'doctor':
        const health = connectorId 
          ? await this.pluginManager!.getHealth(connectorId)
          : await this.pluginManager!.checkAllHealth();
        return connectorId
          ? { 
              ok: true, 
              action: 'doctor', 
              connectorId, 
              healthy: health?.healthy ?? false,
              lastCheck: health?.lastCheck,
              error: health?.error,
            }
          : { 
              ok: true, 
              action: 'doctor', 
              connectors: Array.from(health.entries()).map(([id, h]) => ({
                connectorId: id,
                healthy: h.healthy,
                lastCheck: h.lastCheck,
                error: h.error,
              })),
            };

      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  snapshot(): Record<string, unknown> {
    return {
      connectors: this.userConfig?.connectors ?? {},
    };
  }

  async restore(snapshot: Record<string, unknown>): Promise<void> {
    if (snapshot.connectors) {
      this.userConfig = { connectors: snapshot.connectors as Record<string, any> };
      // Re-initialize on next apply
      this.pluginManager = null;
    }
  }

  async healthcheck(): Promise<boolean> {
    try {
      await this.ensureInitialized();
      const results = await this.pluginManager!.checkAllHealth();
      return Array.from(results.values()).every(h => h.healthy);
    } catch {
      return false;
    }
  }
}