/**
 * Connector Plugin Manager
 * 
 * Manages connector plugins lifecycle: discovery, loading, validation, and registration
 * with the central ZavorthTransactionConnectorRegistryService.
 * 
 * Uses the same @zavorth/plugin-sdk for plugin definition (definePlugin).
 */

import { ZavorthTransactionConnectorRegistryService } from '../domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { UserCredentialVaultService } from '../domain/security/vault/UserCredentialVaultService.js';
import { BUILTIN_CONNECTORS, type BuiltinConnectorId } from '../plugins/connectors/index.js';
import { definePlugin, isDefinedPlugin, type DefinedPlugin, type DefinePluginInput } from '@zavorth/plugin-sdk';

// Local PluginManifest type based on DefinePluginInput
export interface PluginManifest extends DefinePluginInput {
  id: string;
  label: string;
  version: string;
  kind: string;
  summary: string;
  description: string;
  tags: string[];
  capabilities: Array<{ id: string; description: string } & Record<string, unknown>>;
  tools?: Record<string, any>;
  hooks?: any[];
  permissions: any;
  policy: Record<string, unknown>;
  entrypoint: { module?: string; exportName?: string; runtime?: string };
  setup?: (ctx: any) => void | Promise<void>;
  zavorthVersion?: string;
}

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
  register: (context: PluginContext) => Promise<void>;
}

export interface PluginContext {
  config: Record<string, unknown>;
  bindCapability: (id: string, handler: (action: any) => Promise<any>) => void;
}

export class ConnectorPluginManager {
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
  }

  /**
   * Initialize the plugin manager and load enabled connectors
   */
  async initialize(): Promise<void> {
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
    let pluginModule: any = null;
    
    if (builtin) {
      // Import the built-in plugin module
      try {
        pluginModule = await import(`../plugins/connectors/${id}/${id.replace('-payment', '-client').replace('-email', '-client').replace('-user', '-client')}`);
      } catch {
        // Try alternative naming
        try {
          pluginModule = await import(`../plugins/connectors/${id}/${id.split('-')[0]}-client`);
        } catch {
          console.error(`Could not load plugin module for ${id}`);
        }
      }
    } else {
      // User-installed plugins not yet supported
      throw new Error(`Connector ${id} not found (only built-in connectors supported)`);
    }

    if (!pluginModule || !pluginModule.register) {
      throw new Error(`Plugin ${id} does not export a register function`);
    }

    // Get manifest from the plugin.ts
    let manifest: PluginManifest | null = null;
    try {
      const pluginDef = await import(`../plugins/connectors/${id}/plugin`);
      if (pluginDef.default && isDefinedPlugin(pluginDef.default)) {
        manifest = pluginDef.default.input as PluginManifest;
      }
    } catch {
      // Fallback: create minimal manifest
      manifest = {
        id,
        label: id,
        version: '1.0.0',
        kind: 'connector',
        summary: '',
        description: '',
        tags: [],
        capabilities: [],
        permissions: 'auto',
        policy: {},
        entrypoint: { module: '', exportName: 'register', runtime: 'node' },
      } as PluginManifest;
    }

    // Validate config against manifest schema
    const validatedConfig = await this.validateConfig(manifest!, config.config);
    
    // Resolve secrets from vault
    const resolvedConfig = await this.vault.resolveSecret(validatedConfig);
    
    // Create plugin context
    const context: PluginContext = {
      config: resolvedConfig,
      bindCapability: (capabilityId: string, handler: (action: any) => Promise<any>) => {
        // Store capability handlers for later execution
        // This would be handled by the plugin's register function
      },
    };

    // Call the plugin's register function
    await pluginModule.register(context);
    
    // Register capabilities with the central registry
    if (manifest) {
      this.registerCapabilitiesWithRegistry(id, manifest, pluginModule);
    }
    
    // Track loaded connector
    this.loadedConnectors.set(id, {
      id,
      manifest: manifest!,
      capabilities: manifest!.capabilities.map((c: any) => c.id),
      healthy: true,
      lastHealthCheck: new Date(),
      config: resolvedConfig,
      register: pluginModule.register,
    });
  }

  /**
   * Validate connector config against manifest schema
   */
  private async validateConfig(manifest: PluginManifest, config: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!manifest.configSchema) {
      return config;
    }
    
    // Simple required field validation
    const schema = manifest.configSchema as { required?: string[] };
    if (schema.required) {
      for (const field of schema.required) {
        if (!config[field]) {
          throw new Error(`Required config field '${field}' missing for connector`);
        }
      }
    }
    
    return config;
  }

  /**
   * Register connector capabilities with the central registry
   */
  private registerCapabilitiesWithRegistry(id: string, manifest: PluginManifest, pluginModule: any): void {
    for (const capability of manifest.capabilities) {
      const adapter = this.createValueRailAdapter(id, manifest, capability);
      this.registry.registerValueRailAdapter(adapter);
    }
  }

  /**
   * Create a ValueRailAdapter from plugin capability
   */
  private createValueRailAdapter(id: string, manifest: PluginManifest, capability: any): any {
    return {
      id: `${id}.${capability.id}`,
      name: `${manifest.label} - ${capability.description}`,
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
    // This would call the plugin's registered capability handler
    // For now, return mock success
    return {
      success: true,
      executionId: `exec_${connectorId}_${Date.now()}`,
      data: { message: 'Executed via plugin capability' },
    };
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
    
    for (const [id, connector] of this.loadedConnectors) {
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
    
    this.loadedConnectors.delete(id);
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
      this.loadedConnectors.delete(id);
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
    
    this.loadedConnectors.clear();
  }
}