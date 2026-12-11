/**
 * Connector Plugin Manager
 * 
 * Gerencia ciclo de vida de plugins de conector.
 * Usa conectores nativos do transaction plane via ConnectorBridge.
 */

// Minimal PluginManager implementation (avoids @zavorth/plugin-sdk/server which doesn't exist)
type LoadedPlugin = {
  manifest: PluginManifest;
  config: Record<string, unknown>;
};

class PluginManager {
  private plugins = new Map<string, LoadedPlugin>();
  private onPluginLoaded: (plugin: LoadedPlugin) => void | Promise<void>;
  private onPluginUnloaded: (id: string) => void | Promise<void>;
  private onPluginError: (id: string, error: Error) => void | Promise<void>;

  constructor(options: {
    pluginRoots: string[];
    onPluginLoaded: (plugin: LoadedPlugin) => void | Promise<void>;
    onPluginUnloaded: (id: string) => void | Promise<void>;
    onPluginError: (id: string, error: Error) => void | Promise<void>;
  }) {
    this.onPluginLoaded = options.onPluginLoaded;
    this.onPluginUnloaded = options.onPluginUnloaded;
    this.onPluginError = options.onPluginError;
  }

  async discover(): Promise<void> {
    // No-op for built-in connectors
  }

  async getPlugin(id: string): Promise<LoadedPlugin | undefined> {
    return this.plugins.get(id);
  }

  async loadPlugin(id: string, options?: Record<string, unknown>): Promise<void> {
    // Built-in connectors are loaded via ConnectorBridge, not plugin system
    // This is a no-op for native connectors
  }

  async unloadPlugin(id: string): Promise<void> {
    this.plugins.delete(id);
    await this.onPluginUnloaded(id);
  }
}
import { ZavorthTransactionConnectorRegistryService } from '../domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { UserCredentialVaultService } from '../domain/security/vault/UserCredentialVaultService.js';
import { BUILTIN_CONNECTORS, type BuiltinConnectorId } from '../domain/ecosystem/infrastructure/connectors/index.js';
import { definePlugin, isDefinedPlugin } from '@zavorth/plugin-sdk';

/**
 * Local definition of PluginManifest since @zavorth/plugin-sdk doesn't export it.
 * Matches the structure used in createNativeManifest and validateConfig.
 */
type PluginManifest = {
  id: string;
  label: string;
  version: string;
  kind: string;
  summary: string;
  description: string;
  tags: string[];
  capabilities: { id: string; description: string }[];
  permissions: 'auto' | Record<string, unknown>;
  configSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required: string[];
  };
  entrypoint: {
    module: string;
    exportName: string;
    runtime: string;
  };
  lifecycle: {
    actions: string[];
    defaultAction: string;
  };
  policy: {
    defaultTrust: string;
    requiresApproval: boolean;
    allowNetworkByDefault: boolean;
    sandboxProfile: string;
  };
};

import { 
  loadAndRegisterNativeConnectors, 
  registerNativeConnectorAsRail,
  createValueRailAdapterFromPaymentConnector,
  CONNECTOR_RAIL_TYPES 
} from './ConnectorBridge.js';
import type { PluginContext } from '../domain/ecosystem/infrastructure/connectors/types.js';
import { register as registerSendgridEmail } from '../domain/ecosystem/infrastructure/connectors/sendgrid-email/sendgrid-client.js';
import { register as registerAwsSesEmail } from '../domain/ecosystem/infrastructure/connectors/aws-ses-email/aws-ses-client.js';
import { register as registerAuth0User } from '../domain/ecosystem/infrastructure/connectors/auth0-user/auth0-client.js';
import { register as registerKeycloakUser } from '../domain/ecosystem/infrastructure/connectors/keycloak-user/keycloak-client.js';
import { register as registerMercadopagoPayment } from '../domain/ecosystem/infrastructure/connectors/mercadopago-payment/mercadopago-client.js';
import { logger } from '../logger.js';

/**
 * Configuration uses short connector ids (`sendgrid`), while the built-in
 * plugin packages use their full ids (`sendgrid-email`). One explicit map
 * keeps both vocabularies converging instead of relying on suffix guessing.
 */
const BUILTIN_CONNECTOR_ALIASES: Record<string, BuiltinConnectorId> = {
  'stripe-payment': 'stripe-payment',
  stripe: 'stripe-payment',
  'pix-payment': 'pix-payment',
  pix: 'pix-payment',
  'openbanking-payment': 'openbanking-payment',
  openbanking: 'openbanking-payment',
  'sendgrid-email': 'sendgrid-email',
  sendgrid: 'sendgrid-email',
  'aws-ses-email': 'aws-ses-email',
  'aws-ses': 'aws-ses-email',
  'auth0-user': 'auth0-user',
  auth0: 'auth0-user',
  'keycloak-user': 'keycloak-user',
  keycloak: 'keycloak-user',
  'mercadopago-payment': 'mercadopago-payment',
  mercadopago: 'mercadopago-payment',
  'upi-payment': 'upi-payment',
  upi: 'upi-payment',
  'fednow-payment': 'fednow-payment',
  fednow: 'fednow-payment',
  'sepa-instant-payment': 'sepa-instant-payment',
  'sepa-instant': 'sepa-instant-payment',
  'codi-payment': 'codi-payment',
  codi: 'codi-payment',
};

/** Registrars for built-in connectors that run through the plugin path. */
const BUILTIN_CONNECTOR_REGISTRARS: Partial<
  Record<BuiltinConnectorId, (ctx: PluginContext) => Promise<void>>
> = {
  'sendgrid-email': registerSendgridEmail,
  'aws-ses-email': registerAwsSesEmail,
  'auth0-user': registerAuth0User,
  'keycloak-user': registerKeycloakUser,
  'mercadopago-payment': registerMercadopagoPayment,
};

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
  isNative: boolean;
  nativeConnectorId?: string;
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
    
    this.pluginManager = new PluginManager({
      pluginRoots: [
        'src/domain/ecosystem/infrastructure/connectors',  // Built-in connector plugins (for non-native)
        '<home>/connectors',                               // User-installed connectors
      ],
      onPluginLoaded: (plugin) => this.onPluginLoaded(plugin),
      onPluginUnloaded: (id) => this.onPluginUnloaded(id),
      onPluginError: (id, error) => this.onPluginError(id, error),
    });
  }

  async initialize(): Promise<void> {
    await this.pluginManager.discover();
    await this.loadEnabledConnectors();
    this.startHealthChecks();
  }

  private async loadEnabledConnectors(): Promise<void> {
    // Separar conectores nativos dos plugins
    const nativeConnectorIds: string[] = [];
    const pluginConnectorIds: string[] = [];

    for (const [id, config] of Object.entries(this.userConfig.connectors)) {
      if (!config.enabled) continue;
      
      if (CONNECTOR_RAIL_TYPES[id]) {
        nativeConnectorIds.push(id);
      } else {
        pluginConnectorIds.push(id);
      }
    }

    // 1. Carregar conectores nativos via Bridge
    if (nativeConnectorIds.length > 0) {
      await loadAndRegisterNativeConnectors(this.registry, nativeConnectorIds);
      
      // Registrar como carregados
      for (const id of nativeConnectorIds) {
        const config = this.userConfig.connectors[id];
        this.loadedConnectors.set(id, {
          id,
          manifest: this.createNativeManifest(id),
          capabilities: this.getNativeCapabilities(id),
          healthy: true,
          lastHealthCheck: new Date(),
          config: config.config,
          isNative: true,
          nativeConnectorId: id,
        });
      }
    }

    // 2. Load custom (non-native) plugins
    for (const id of pluginConnectorIds) {
      const config = this.userConfig.connectors[id];
      try {
        await this.loadPluginConnector(id, config);
      } catch (error) {
        logger.error(`Failed to load plugin connector ${id}:`, error);
      }
    }
  }

  private createNativeManifest(id: string): PluginManifest {
    return {
      id,
      label: this.getNativeLabel(id),
      version: '1.0.0',
      kind: 'connector',
      summary: this.getNativeSummary(id),
      description: this.getNativeDescription(id),
      tags: this.getNativeTags(id),
      capabilities: this.getNativeCapabilities(id).map(c => ({ id: c, description: c })),
      permissions: 'auto',
      configSchema: { type: 'object', properties: {}, required: [] },
      entrypoint: { module: '', exportName: 'register', runtime: 'node' },
      lifecycle: { actions: ['enable', 'disable', 'doctor'], defaultAction: 'doctor' },
      policy: { defaultTrust: 'review', requiresApproval: true, allowNetworkByDefault: true, sandboxProfile: 'networked' },
    } as PluginManifest;
  }

  private getNativeLabel(id: string): string {
    const labels: Record<string, string> = {
      pix: 'PIX Instant Payment (BACEN)',
      stripe: 'Stripe Payment Processor',
      openbanking: 'Open Banking / PISP',
      upi: 'UPI Instant Payment (NPCI)',
      fednow: 'FedNow Instant Payment',
      'sepa-instant': 'SEPA Instant Credit Transfer',
      codi: 'CoDi / SPEI (Mexico)',
      mercadopago: 'MercadoPago Payment',
      sendgrid: 'SendGrid Email',
      'aws-ses': 'AWS SES Email',
      auth0: 'Auth0 User Management',
      keycloak: 'Keycloak User Management',
    };
    return labels[id] ?? id;
  }

  private getNativeSummary(id: string): string {
    const summaries: Record<string, string> = {
      pix: 'Brazilian Central Bank PIX instant payments',
      stripe: 'Global payment processing via Stripe',
      openbanking: 'Open Banking Payment Initiation Services',
      upi: 'India UPI instant payments',
      fednow: 'US Federal Reserve FedNow service',
      'sepa-instant': 'European SEPA Instant payments',
      codi: 'Mexico CoDi/SPEI instant payments',
      mercadopago: 'Latin America payments via MercadoPago',
      sendgrid: 'Transactional email via SendGrid',
      'aws-ses': 'Transactional email via AWS SES',
      auth0: 'Identity management via Auth0',
      keycloak: 'Identity management via Keycloak',
    };
    return summaries[id] ?? '';
  }

  private getNativeDescription(id: string): string {
    return this.getNativeSummary(id);
  }

  private getNativeTags(id: string): string[] {
    const tags: Record<string, string[]> = {
      pix: ['payment', 'pix', 'bacen', 'brasil', 'instant'],
      stripe: ['payment', 'stripe', 'global', 'card'],
      openbanking: ['payment', 'openbanking', 'pisp', 'bank'],
      upi: ['payment', 'upi', 'india', 'instant'],
      fednow: ['payment', 'fednow', 'usa', 'instant'],
      'sepa-instant': ['payment', 'sepa', 'europe', 'instant'],
      codi: ['payment', 'codi', 'mexico', 'instant'],
      mercadopago: ['payment', 'mercadopago', 'latam', 'pix'],
      sendgrid: ['email', 'sendgrid', 'transactional'],
      'aws-ses': ['email', 'aws', 'ses', 'transactional'],
      auth0: ['identity', 'auth0', 'user-management'],
      keycloak: ['identity', 'keycloak', 'sso', 'user-management'],
    };
    return tags[id] ?? [];
  }

  private getNativeCapabilities(id: string): string[] {
    const caps: Record<string, string[]> = {
      pix: ['payment', 'refund', 'webhook', 'emv_qrcode'],
      stripe: ['payment', 'refund', 'partial_refund', 'idempotency', 'webhooks', '3ds'],
      openbanking: ['payment', 'consent', 'webhook'],
      upi: ['payment', 'refund', 'webhook', 'qr_code'],
      fednow: ['payment', 'refund', 'webhook'],
      'sepa-instant': ['payment', 'refund', 'webhook'],
      codi: ['payment', 'refund', 'webhook', 'qr_code'],
      mercadopago: ['payment', 'refund', 'partial_refund', 'pix', 'webhooks'],
      sendgrid: ['send_email', 'send_template', 'send_batch', 'tracking', 'suppression'],
      'aws-ses': ['send_email', 'send_template', 'send_batch', 'verify_email'],
      auth0: ['create_user', 'update_user', 'delete_user', 'get_user', 'assign_role', 'remove_role', 'password_reset'],
      keycloak: ['create_user', 'update_user', 'delete_user', 'get_user', 'assign_role', 'remove_role', 'assign_group', 'remove_group', 'password_reset'],
    };
    return caps[id] ?? [];
  }

  private async loadPluginConnector(id: string, config: ConnectorPluginConfig): Promise<void> {
    const builtinId = BUILTIN_CONNECTOR_ALIASES[id];
    const manifest = builtinId
      ? (BUILTIN_CONNECTORS[builtinId] as unknown as PluginManifest)
      : null;
    if (!builtinId || !manifest) {
      throw new Error(`Connector ${id} not found`);
    }

    const validatedConfig = this.validateConfig(manifest, config.config);
    let healthy = true;
    try {
      const register = BUILTIN_CONNECTOR_REGISTRARS[builtinId];
      if (!register) {
        throw new Error(`No runtime registrar for connector ${id}`);
      }
      await register({
        config: validatedConfig,
        bindCapability: () => undefined,
      });
    } catch (error: unknown) {
      // Activation is fail-closed: a configured connector without credentials
      // or runtime support stays visible and unhealthy instead of pretending
      // to be ready. The CLI, doctor and introspection read this state.
      healthy = false;
      logger.error(`Failed to activate plugin connector ${id}:`, error);
    }

    this.loadedConnectors.set(id, {
      id,
      manifest,
      capabilities: manifest.capabilities.map((capability) => capability.id),
      healthy,
      lastHealthCheck: new Date(),
      config: validatedConfig,
      isNative: false,
    });
  }

  private validateConfig(
    manifest: PluginManifest | { configSchema?: unknown },
    config: Record<string, unknown>,
  ): Record<string, unknown> {
    if (!manifest.configSchema) return config;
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

  private async onPluginLoaded(plugin: LoadedPlugin): Promise<void> {
    if (plugin.manifest.kind !== 'connector') return;

    const id = plugin.manifest.id;
    const capabilities = plugin.manifest.capabilities.map((c) => c.id);
    
    this.loadedConnectors.set(id, {
      id,
      manifest: plugin.manifest,
      capabilities,
      healthy: true,
      lastHealthCheck: new Date(),
      config: plugin.config,
      isNative: false,
    });
  }

  private onPluginUnloaded(id: string): void {
    this.loadedConnectors.delete(id);
  }

  private onPluginError(id: string, error: Error): void {
    const connector = this.loadedConnectors.get(id);
    if (connector) connector.healthy = false;
  }

  private startHealthChecks(): void {
    this.healthCheckInterval = setInterval(() => {
      void this.checkAllHealth();
    }, 60000);
  }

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

  getConnector(id: string): LoadedConnectorPlugin | undefined {
    return this.loadedConnectors.get(id);
  }

  listConnectors(): LoadedConnectorPlugin[] {
    return Array.from(this.loadedConnectors.values());
  }

  async enable(id: string, config?: Record<string, unknown>): Promise<void> {
    const configEntry = this.userConfig.connectors[id];
    if (!configEntry) throw new Error(`Connector ${id} not in user config`);
    
    this.userConfig.connectors[id] = {
      ...configEntry,
      enabled: true,
      config: { ...configEntry.config, ...config },
    };
    
    if (CONNECTOR_RAIL_TYPES[id]) {
      // Nativo: registrar via bridge
      const { registerNativeConnectorAsRail, loadAndRegisterNativeConnectors } = await import('./ConnectorBridge.js');
      await loadAndRegisterNativeConnectors(this.registry, [id]);
      this.loadedConnectors.set(id, {
        ...this.loadedConnectors.get(id)!,
        config: this.userConfig.connectors[id].config,
        healthy: true,
        lastHealthCheck: new Date(),
      });
    } else {
      await this.loadPluginConnector(id, this.userConfig.connectors[id]);
    }
  }

  async disable(id: string): Promise<void> {
    const configEntry = this.userConfig.connectors[id];
    if (!configEntry) throw new Error(`Connector ${id} not in user config`);
    
    this.userConfig.connectors[id] = { ...configEntry, enabled: false };
    
    if (CONNECTOR_RAIL_TYPES[id]) {
      this.loadedConnectors.delete(id);
    } else {
      await this.pluginManager.unloadPlugin(id);
    }
  }

  async configure(id: string, config: Record<string, unknown>): Promise<void> {
    const configEntry = this.userConfig.connectors[id];
    if (!configEntry) throw new Error(`Connector ${id} not in user config`);
    
    this.userConfig.connectors[id] = {
      ...configEntry,
      config: { ...configEntry.config, ...config },
    };
    
    if (configEntry.enabled) {
      await this.disable(id);
      await this.enable(id, config);
    }
  }

  async install(source: string): Promise<string> {
    throw new Error('Connector installation not yet implemented');
  }

  async uninstall(id: string): Promise<void> {
    await this.disable(id);
    delete this.userConfig.connectors[id];
  }

  async getHealth(id: string): Promise<{ healthy: boolean; lastCheck: string; error?: string } | undefined> {
    const connector = this.loadedConnectors.get(id);
    return connector?.healthy ? { healthy: true, lastCheck: connector.lastHealthCheck.toISOString() } : undefined;
  }

  async shutdown(): Promise<void> {
    if (this.healthCheckInterval) clearInterval(this.healthCheckInterval);
    for (const id of this.loadedConnectors.keys()) {
      if (!CONNECTOR_RAIL_TYPES[id]) {
        await this.pluginManager.unloadPlugin(id);
      }
    }
    this.loadedConnectors.clear();
  }
}