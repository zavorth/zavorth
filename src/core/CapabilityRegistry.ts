/**
 * Capability Registry
 *
 * Central registry for capability-based service discovery.
 * Provides dynamic discovery, health monitoring, and agentic auto-registration.
 */

import type {
  CapabilityProvider,
  CapabilityRegistry as ICapabilityRegistry,
  ConnectorHealth,
} from '../contracts/connector/TransactionConnectorContracts.js';

/**
 * Registry entry for a capability provider
 */
interface RegistryEntry {
  provider: CapabilityProvider;
  health: ConnectorHealth;
  lastHealthCheck: number;
  checkInterval: ReturnType<typeof setInterval> | null;
}

/**
 * Configuration for the capability registry
 */
export interface CapabilityRegistryConfig {
  /** Default health check interval in milliseconds */
  defaultHealthCheckIntervalMs: number;
  /** Maximum time to wait for health check */
  healthCheckTimeoutMs: number;
  /** Whether to start health checks automatically */
  autoStartHealthChecks: boolean;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: CapabilityRegistryConfig = {
  defaultHealthCheckIntervalMs: 30_000,
  healthCheckTimeoutMs: 5_000,
  autoStartHealthChecks: true,
};

/**
 * Capability Registry Implementation
 *
 * Provides dynamic, agentic service discovery with:
 * - Auto-registration with health monitoring
 * - Capability-based discovery
 * - Health checks with configurable intervals
 * - Automatic failover support
 */
export class CapabilityRegistry implements ICapabilityRegistry {
  private readonly providers = new Map<string, RegistryEntry>();
  private readonly config: CapabilityRegistryConfig;
  private readonly healthCheckTimeouts = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(config: Partial<CapabilityRegistryConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Registers a capability provider with auto-health monitoring
   */
  register(provider: CapabilityProvider): void {
    const existing = this.providers.get(provider.type);
    if (existing) {
      existing.checkInterval && clearInterval(existing.checkInterval);
      existing.checkInterval = null;
    }

    const entry: RegistryEntry = {
      provider,
      health: {
        healthy: true,
        lastCheck: new Date().toISOString(),
      },
      lastHealthCheck: 0,
      checkInterval: null,
    };

    this.providers.set(provider.type, entry);

    // Start health checks if enabled
    if (this.config.autoStartHealthChecks && provider.healthCheck) {
      this.startHealthCheck(provider.type);
    }

    // Emit registration event
    this.emit('register', { type: provider.type, provider });
  }

  /**
   * Unregisters a capability provider
   */
  unregister(type: string): void {
    const entry = this.providers.get(type);
    if (entry) {
      entry.checkInterval && clearInterval(entry.checkInterval);
      this.healthCheckTimeouts.get(type) && clearTimeout(this.healthCheckTimeouts.get(type));
      this.providers.delete(type);
      this.emit('unregister', { type });
    }
  }

  /**
   * Gets a provider by type
   */
  get<T extends CapabilityProvider>(type: string): T | undefined {
    return this.providers.get(type)?.provider as T | undefined;
  }

  /**
   * Finds all providers with a specific capability
   */
  findByCapability(capability: string): CapabilityProvider[] {
    const results: CapabilityProvider[] = [];
    for (const entry of this.providers.values()) {
      if (entry.provider.capabilities.includes(capability) && entry.health.healthy) {
        results.push(entry.provider);
      }
    }
    return results;
  }

  /**
   * Lists all registered providers
   */
  list(): CapabilityProvider[] {
    return Array.from(this.providers.values())
      .filter(e => e.health.healthy)
      .map(e => e.provider);
  }

  /**
   * Lists all providers (including unhealthy)
   */
  listAll(): CapabilityProvider[] {
    return Array.from(this.providers.values()).map(e => e.provider);
  }

  /**
   * Checks if a capability is available
   */
  hasCapability(capability: string): boolean {
    return this.findByCapability(capability).length > 0;
  }

  /**
   * Gets the health status of a provider
   */
  getHealth(type: string): ConnectorHealth | undefined {
    return this.providers.get(type)?.health;
  }

  /**
   * Gets all provider health statuses
   */
  getAllHealth(): Map<string, ConnectorHealth> {
    const health = new Map<string, ConnectorHealth>();
    for (const [type, entry] of this.providers.entries()) {
      health.set(type, entry.health);
    }
    return health;
  }

  /**
   * Forces a health check for a specific provider
   */
  async checkHealth(type: string): Promise<ConnectorHealth | undefined> {
    const entry = this.providers.get(type);
    if (!entry || !entry.provider.healthCheck) {
      return entry?.health;
    }

    return this.performHealthCheck(type, entry);
  }

  /**
   * Forces health checks for all providers
   */
  async checkAllHealth(): Promise<Map<string, ConnectorHealth>> {
    const promises = Array.from(this.providers.keys()).map(type => this.checkHealth(type));
    await Promise.allSettled(promises);
    return this.getAllHealth();
  }

  /**
   * Starts periodic health checks for a provider
   */
  private startHealthCheck(type: string): void {
    const entry = this.providers.get(type);
    if (!entry || !entry.provider.healthCheck || entry.checkInterval) {
      return;
    }

    // Initial check
    void this.performHealthCheck(type, entry);

    // Periodic checks
    entry.checkInterval = setInterval(() => {
      void this.performHealthCheck(type, entry);
    }, this.config.defaultHealthCheckIntervalMs);
  }

  /**
   * Performs a single health check
   */
  private async performHealthCheck(type: string, entry: RegistryEntry): Promise<ConnectorHealth> {
    if (!entry.provider.healthCheck) {
      return entry.health;
    }

    const timeoutId = setTimeout(() => {
      const health: ConnectorHealth = {
        healthy: false,
        lastCheck: new Date().toISOString(),
        error: 'Health check timeout',
      };
      entry.health = health;
      this.emit('healthChange', { type, health });
    }, this.config.healthCheckTimeoutMs);

    this.healthCheckTimeouts.set(type, timeoutId);

    try {
      const observedHealth = await entry.provider.healthCheck!();
      clearTimeout(timeoutId);
      this.healthCheckTimeouts.delete(type);

      const health: ConnectorHealth = {
        ...observedHealth,
        lastCheck: new Date().toISOString(),
      };
      entry.health = health;
      entry.lastHealthCheck = Date.now();

      this.emit('healthChange', { type, health: entry.health });
      return entry.health;
    } catch (error) {
      clearTimeout(timeoutId);
      this.healthCheckTimeouts.delete(type);

      const health: ConnectorHealth = {
        healthy: false,
        lastCheck: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error),
      };
      entry.health = health;
      this.emit('healthChange', { type, health });
      return health;
    }
  }

  /**
   * Gets all registered provider types
   */
  getTypes(): string[] {
    return Array.from(this.providers.keys());
  }

  /**
   * Gets provider metadata
   */
  getMetadata(type: string): CapabilityProvider['metadata'] | undefined {
    return this.providers.get(type)?.provider.metadata;
  }

  /**
   * Shuts down the registry, cleaning up all intervals
   */
  shutdown(): void {
    for (const [type, entry] of this.providers.entries()) {
      entry.checkInterval && clearInterval(entry.checkInterval);
      this.healthCheckTimeouts.get(type) && clearTimeout(this.healthCheckTimeouts.get(type));
    }
    this.providers.clear();
    this.healthCheckTimeouts.clear();
  }

  // Event emitter implementation (minimal)
  private listeners = new Map<string, Set<(data: unknown) => void>>();

  on(event: string, listener: (data: unknown) => void): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);
  }

  off(event: string, listener: (data: unknown) => void): void {
    this.listeners.get(event)?.delete(listener);
  }

  private emit(event: string, data: unknown): void {
    this.listeners.get(event)?.forEach(listener => {
      try {
        listener(data);
      } catch (error) {
        console.error(`Error in CapabilityRegistry listener for ${event}:`, error);
      }
    });
  }
}

/**
 * Singleton instance
 */
let _instance: CapabilityRegistry | null = null;

/**
 * Gets the global capability registry instance
 */
export function getCapabilityRegistry(config?: Partial<{
  defaultHealthCheckIntervalMs: number;
  healthCheckTimeoutMs: number;
  autoStartHealthChecks: boolean;
}>): CapabilityRegistry {
  if (!_instance) {
    _instance = new CapabilityRegistry(config);
  }
  return _instance;
}

/**
 * Sets the global instance (for testing)
 */
export function setCapabilityRegistry(instance: CapabilityRegistry): void {
  _instance = instance;
}

/**
 * Resets the global instance (for testing)
 */
export function resetCapabilityRegistry(): void {
  if (_instance) {
    _instance.shutdown();
    _instance = null;
  }
}