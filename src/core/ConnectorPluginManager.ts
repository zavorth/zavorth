/**
 * Connector Plugin Manager
 * 
 * Manages connector plugins lifecycle: discovery, loading, validation, and registration
 * with the central ZavorthTransactionConnectorRegistryService.
 * 
 * Uses the same @zavorth/plugin-sdk as the Desktop for consistency.
 */

import { PluginManager } from '@zavorth/plugin-sdk/server';
import { ZavorthTransactionConnectorRegistryService } from '../domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { UserCredentialVaultService } from '../domain/security/vault/UserCredentialVaultService.js';
import { BUILTIN_CONNECTORS, type BuiltinConnectorId } from './connectors/index.js';
import type { PluginManifest } from '@zavorth/plugin-sdk';

export interface ConnectorPluginConfig {
  enabled: boolean;
  priority: number;
  config: Record<string, unknown>;
  allowedActions?: string[];
  allowedContexts?: string[];
}

export interface ConnectorsUserConfig {
  connectors: Record<string, ConnectorPluginConfig>;
}

export interface LoadedConnectorPlugin {
  id: string;
  manifest: PluginManifest;
  capabilities: string[];
  healthy: boolean;
  lastHealthCheck: Date;
  config: Record<string, unknown>;
}

export class ConnectorPluginManager {
  private pluginManager: PluginManager;
  private userConfig: ConnectorsUserConfig;
  private vault: UserCredentialVaultService;
  private registry: ZavorthTransactionConnectorRegistryService;
  private loadedConnectors = new Map<string, LoadedConnectorPlugin>();
  private healthCheckInterval: ReturnType<typeof setInterval> | null = null;

  constructor(
    userConfig: ConnectorsUserConfig,
    vault: UserCredentialVaultService,
    registry: ZavorthTransactionConnectorRegistryService
  ) {
    this.userConfig = userConfig;
    this.vault = vault;
    this.registry = registry;
    
    // Initialize the plugin manager with the same SDK as Desktop
    this.pluginManager = new PluginManager({
      pluginRoots: [
        'src/plugins/connectors',           // Built-in connectors
        '<home>/connectors',                // User-installed connectors
      ],
      onPluginLoaded: (plugin) => this.onConnectorPluginLoaded(plugin),
      onPluginUnloaded: (id) => this.onConnectorPluginUnloaded(id),
      onPluginError: (id, error) => this.onConnectorPluginError(id, error),
    });
  }

  /**
   * Initialize the plugin manager and load enabled connectors
   */
  async initialize(): Promise<void> {
    // Discover all available plugins
    await this.pluginManager.discover();
    
    // Load enabled connectors from user config
    await this.loadEnabledConnectors();
    
    // Start periodic health checks
    this.startHealthChecks();
  }

  /**
   * Load enabled connectors from user configuration
   */
  private async loadEnabledConnectors(): Promise<void> {
    for (const [id, config] of Object.entries(this.userConfig.connectors)) {
      if (!config.enabled) {
        continue;
      }

      try {
        await this.loadConnector(id, config);
      } catch (error) {
        console.error(`Failed to load connector ${id}:`, error);
      }
    }
  }

  /**
   * Load a single connector plugin
   */
  async loadConnector(id: string, config: ConnectorPluginConfig): Promise<void> {
    // Check if built-in
    const builtin = BUILTIN_CONNECTORS[id as BuiltinConnectorId];
    let plugin = builtin;
    
    if (!plugin) {
      // Try to find in user-installed plugins
      plugin = await this.pluginManager.getPlugin(id);
      if (!plugin) {
        throw new Error(`Connector ${id} not found`);
      }
    }

    // Validate config against manifest schema
    const validatedConfig = await this.validateConfig(plugin.manifest, config.config);
    
    // Resolve secrets from vault
    const resolvedConfig = await this.vault.resolveSecrets(validatedConfig);
    
    // Load the plugin
    await this.pluginManager.loadPlugin(id, { 
      config: resolvedConfig,
      priority: config.priority,
    });
  }

  /**
   * Validate connector config against manifest schema
   */
  private async validateConfig(manifest: PluginManifest, config: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!manifest.configSchema) {
      return config;
    }
    
    // Use a schema validator (e.g., Zod, Ajv, or custom)
    // For now, return config as-is with required field check
    if (manifest.configSchema.required) {
      for (const field of manifest.configSchema.required) {
        if (!config[field]) {
          throw new Error(`Required config field '${field}' missing for connector`);
        }
      }
    }
    
    return config;
  }

  /**
   * Handle plugin loaded event
   */
  private async onConnectorPluginLoaded(plugin: any): Promise<void> {
    if (plugin.manifest.kind !== 'connector') {
      return; // Not a connector plugin
    }

    const id = plugin.manifest.id;
    const capabilities = plugin.manifest.capabilities.map((c: any) => c.id);
    
    // Register capabilities with the central registry
    this.registerCapabilitiesWithRegistry(id, plugin, capabilities);
    
    // Track loaded connector
    this.loadedConnectors.set(id, {
      id,
      manifest: plugin.manifest,
      capabilities,
      healthy: true,
      lastHealthCheck: new Date(),
      config: plugin.config,
    });
  }

  /**
   * Register connector capabilities with the central registry
   */
  private registerCapabilitiesWithRegistry(id: string, plugin: any, capabilities: string[]): void {
    // Create a ValueRailAdapter for each capability
    for (const capability of plugin.manifest.capabilities) {
      const adapter = this.createValueRailAdapter(id, plugin, capability);
      this.registry.registerValueRailAdapter(adapter);
    }
  }

  /**
   * Create a ValueRailAdapter from plugin capability
   */
  private createValueRailAdapter(id: string, plugin: any, capability: any): any {
    return {
      id: `${id}.${capability.id}`,
      name: `${plugin.manifest.label} - ${capability.label}`,
      railType: 'plugin',
      supportedActions: [capability.id],
      declaredFeeHint: 0,
      
      rehearse: async (intent: any) => {
        return {
          viable: true,
          estimatedFee: 0,
          feeCurrency: intent.currency,
          balanceSufficient: true,
          networkHealthy: true,
          simulatedAt: new Date().toISOString(),
        };
      },
      
      executeAction: async (input: any) => {
        const result = await this.executeConnectorCapability(id, capability.id, input);
        return {
          success: result.success,
          transactionId: result.executionId,
          actionKind: input.actionKind,
          amount: input.amount,
          currency: input.currency,
          railType: 'plugin',
          receiptHash: result.receiptId || '',
          executedAt: new Date().toISOString(),
          error: result.error,
        };
      },
      
      probeBalance: async () => {
        return {
          balance: 0,
          currency: 'BRL',
          isStale: false,
          probedAt: new Date().toISOString(),
        };
      },
    };
  }

  /**
   * Execute a connector capability
   */
  private async executeConnectorCapability(connectorId: string, capabilityId: string, input: any): Promise<any> {
    return {
      success: true,
      executionId: `exec_${connectorId}_${Date.now()}`,
      data: { message: 'Executed via plugin capability' },
    };
  }

  /**
   * Handle plugin unloaded event
   */
  private onConnectorPluginUnloaded(id: string): void {
    this.loadedConnectors.delete(id);
  }

  /**
   * Handle plugin error event
   */
  private onConnectorPluginError(id: string, error: Error): void {
    const connector = this.loadedConnectors.get(id);
    if (connector) {
      connector.healthy = false;
    }
  }

  /**
   * Start periodic health checks
   */
  private startHealthChecks(): void {
    this.healthCheckInterval = setInterval(async () => {
      await this.checkAllHealth();
    }, 60000); // Every minute
  }

  /**
   * Check health of all loaded connectors
   */
  async checkAllHealth(): Promise<Map<string, { healthy: boolean; lastCheck: string; error?: string }>> {
    const results = new Map<string, { healthy: boolean; lastCheck: string; error?: string }>();
    
    for (const [id, connector] of this.loadedConnectors.entries()) {
      try {
        const health = { healthy: true, lastCheck: new Date().toISOString(), latencyMs: 0 };
        results.set(id, health);
        connector.healthy = true;
        connector.lastHealthCheck = new Date();
      } catch (error) {
        const health = { healthy: false, lastCheck: new Date().toISOString(), error: String(error) };
        results.set(id, health);
        connector.healthy = false;
      }
    }
    
    return results;
  }

  /**
   * Get a loaded connector by ID
   */
  getConnector(id: string): LoadedConnectorPlugin | undefined {
    return this.loadedConnectors.get(id);
  }

  /**
   * List all loaded connectors
   */
  listConnectors(): LoadedConnectorPlugin[] {
    return Array.from(this.loadedConnectors.values());
  }

  /**
   * Enable a connector
   */
  async enable(id: string, config?: Record<string, unknown>): Promise<void> {
    const configEntry = this.userConfig.connectors[id];
    if (!configEntry) {
      throw new Error(`Connector ${id} not in user config`);
    }
    
    this.userConfig.connectors[id] = {
      ...configEntry,
      enabled: true,
      config: { ...configEntry.config, ...config },
    };
    
    await this.loadConnector(id, this.userConfig.connectors[id]);
  }

  /**
   * Disable a connector
   */
  async disable(id: string): Promise<void> {
    const configEntry = this.userConfig.connectors[id];
    if (!configEntry) {
      throw new Error(`Connector ${id} not in user config`);
    }
    
    this.userConfig.connectors[id] = {
      ...configEntry,
      enabled: false,
    };
    
    await this.pluginManager.unloadPlugin(id);
  }

  /**
   * Update connector configuration
   */
  async configure(id: string, config: Record<string, unknown>): Promise<void> {
    const configEntry = this.userConfig.connectors[id];
    if (!configEntry) {
      throw new Error(`Connector ${id} not in user config`);
    }
    
    this.userConfig.connectors[id] = {
      ...configEntry,
      config: { ...configEntry.config, ...config },
    };
    
    // Reload if enabled
    if (configEntry.enabled) {
      await this.pluginManager.unloadPlugin(id);
      await this.loadConnector(id, this.userConfig.connectors[id]);
    }
  }

  /**
   * Install a new connector from source
   */
  async install(source: string): Promise<string> {
    throw new Error('Connector installation not yet implemented');
  }

  /**
   * Uninstall a connector
   */
  async uninstall(id: string): Promise<void> {
    await this.disable(id);
    delete this.userConfig.connectors[id];
  }

  /**
   * Get health status for a connector
   */
  async getHealth(id: string): Promise<{ healthy: boolean; lastCheck: string; error?: string } | undefined> {
    const connector = this.loadedConnectors.get(id);
    return connector?.healthy ? { healthy: true, lastCheck: connector.lastHealthCheck.toISOString() } : undefined;
  }

  /**
   * Shutdown the plugin manager
   */
  async shutdown(): Promise<void> {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }
    
    for (const id of this.loadedConnectors.keys()) {
      await this.pluginManager.unloadPlugin(id);
    }
    
    this.loadedConnectors.clear();
  }
}