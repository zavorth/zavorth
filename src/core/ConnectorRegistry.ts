/**
 * Connector Registry
 *
 * Transaction connector registry with auto-registration, health monitoring,
 * capability-based discovery, and automatic fallback support.
 */

import { createHash } from 'node:crypto';
import type {
  TransactionConnector,
  ConnectorRegistry as IConnectorRegistry,
  TransactionAction,
  ConnectorExecutionResult,
  ConnectorValidationResult,
  ConnectorHealth,
  ConnectorMetadata,
  CapabilityProvider,
} from '../contracts/connector/TransactionConnectorContracts.js';
import type { ZavorthValueRailAdapter } from '../contracts/transaction/ZavorthTransactionPlaneContract.js';
import { CapabilityRegistry, getCapabilityRegistry } from '../core/CapabilityRegistry.js';
import { logger } from '../logger.js';

/**
 * Registry entry for a transaction connector.
 *
 * Health state lives here rather than on the connector: the connector contract
 * is immutable from the registry's side (`ConnectorHealth` fields are
 * readonly), so the registry owns the last observed snapshot.
 */
interface ConnectorRegistryEntry {
  connector: TransactionConnector;
  priority: number;
  registeredAt: number;
  healthCheckInterval: ReturnType<typeof setInterval> | null;
  health: ConnectorHealth;
}

/**
 * Registration input for value-rail adapters: the transaction-plane adapter
 * contract plus the descriptive fields the capability descriptor carries.
 */
type ValueRailAdapterRegistration = ZavorthValueRailAdapter & {
  version?: string;
  description?: string;
  category?: string;
  tags?: string[];
  author?: string;
};

/**
 * Configuration for the connector registry
 */
export interface ConnectorRegistryConfig {
  /** Default health check interval in milliseconds */
  defaultHealthCheckIntervalMs: number;
  /** Health check timeout in milliseconds */
  healthCheckTimeoutMs: number;
  /** Whether to start health checks automatically */
  autoStartHealthChecks: boolean;
  /** Enable automatic fallback on failure */
  enableAutoFallback: boolean;
  /** Maximum number of fallback attempts */
  maxFallbackAttempts: number;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: ConnectorRegistryConfig = {
  defaultHealthCheckIntervalMs: 30_000,
  healthCheckTimeoutMs: 5_000,
  autoStartHealthChecks: true,
  enableAutoFallback: true,
  maxFallbackAttempts: 3,
};

/**
 * Action priority for connector selection
 */
interface ActionPriority {
  actionType: string;
  connectorId: string;
  priority: number;
  healthWeight: number;
}

/**
 * Connector Registry Implementation
 *
 * Features:
 * - Auto-registration with static initialization blocks
 * - Capability-based discovery
 * - Health monitoring with periodic checks
 * - Automatic fallback on failure
 * - Priority-based connector selection
 * - Health monitoring with automatic failover
 */
export class ConnectorRegistry {
  private readonly connectors = new Map<string, ConnectorRegistryEntry>();
  private readonly actionPriorities = new Map<string, ActionPriority[]>();
  private readonly config: ConnectorRegistryConfig;
  private readonly healthCheckTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly capabilityRegistry: CapabilityRegistry;

  constructor(config: Partial<ConnectorRegistryConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    this.capabilityRegistry = getCapabilityRegistry({
      defaultHealthCheckIntervalMs: this.config.defaultHealthCheckIntervalMs,
      healthCheckTimeoutMs: this.config.healthCheckTimeoutMs,
      autoStartHealthChecks: this.config.autoStartHealthChecks,
    });
  }

  /**
   * Registers a connector with auto-health monitoring
   */
  register(connector: TransactionConnector): void {
    const existing = this.connectors.get(connector.id);
    if (existing) {
      existing.healthCheckInterval && clearInterval(existing.healthCheckInterval);
    }

    const entry: ConnectorRegistryEntry = {
      connector,
      priority: this.calculatePriority(connector),
      registeredAt: Date.now(),
      healthCheckInterval: null,
      health: { healthy: true, lastCheck: new Date().toISOString() },
    };

    this.connectors.set(connector.id, entry);
    this.rebuildActionPriorities();

    // Register with capability registry
    this.capabilityRegistry.register({
      type: connector.id,
      name: connector.name,
      version: connector.version,
      capabilities: connector.capabilities.map(c => c.type),
      isHealthy: entry.health.healthy,
      healthCheck: connector.healthCheck.bind(connector),
      metadata: connector.metadata,
    });

    // Start health checks if enabled
    if (this.config.autoStartHealthChecks) {
      this.startHealthCheck(connector.id);
    }

    this.emit('register', { id: connector.id, connector });
  }

  /**
   * Unregisters a connector
   */
  unregister(id: string): void {
    const entry = this.connectors.get(id);
    if (entry) {
      entry.healthCheckInterval && clearInterval(entry.healthCheckInterval);
      this.capabilityRegistry.unregister(entry.connector.id);
      this.connectors.delete(id);
      this.rebuildActionPriorities();
      this.emit('unregister', { id });
    }
  }

  /**
   * Gets a connector by ID
   */
  get(id: string): TransactionConnector | undefined {
    return this.connectors.get(id)?.connector;
  }

  /**
   * Finds connectors that support a specific action
   */
  findByAction(actionType: string): TransactionConnector[] {
    const priorities = this.actionPriorities.get(actionType) || [];
    return priorities
      .filter(p => {
        const entry = this.connectors.get(p.connectorId);
        return entry && entry.health.healthy;
      })
      .map(p => this.connectors.get(p.connectorId)!.connector)
      .sort((a, b) => {
        const pa = this.actionPriorities.get(actionType)?.find(p => p.connectorId === a.id)?.priority ?? 0;
        const pb = this.actionPriorities.get(actionType)?.find(p => p.connectorId === b.id)?.priority ?? 0;
        return pb - pa; // Higher priority first
      });
  }

  /**
   * Finds the best connector for an action (considers health, priority, capabilities)
   */
  findBestForAction(actionType: string): TransactionConnector | null {
    const connectors = this.findByAction(actionType);
    if (connectors.length === 0) {
      return null;
    }

    // Score each connector based on health, priority, and capabilities
    const scored = connectors.map(connector => {
      const entry = this.connectors.get(connector.id)!;
      const priorityEntry = this.actionPriorities.get(actionType)?.find(p => p.connectorId === connector.id);
      const priority = priorityEntry?.priority ?? 0;
      const healthWeight = priorityEntry?.healthWeight ?? 1;
      const capabilityMatch = connector.supportedActions.includes(actionType) ? 10 : 0;

      return {
        connector,
        score: priority * healthWeight + capabilityMatch,
      };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored[0]?.connector ?? null;
  }

  /**
   * Lists all registered connectors
   */
  list(): TransactionConnector[] {
    return Array.from(this.connectors.values())
      .filter(e => e.health.healthy)
      .map(e => e.connector);
  }

  /**
   * Lists all connectors (including unhealthy)
   */
  listAll(): TransactionConnector[] {
    return Array.from(this.connectors.values()).map(e => e.connector);
  }

  /**
   * Gets connectors by category
   */
  listByCategory(category: string): TransactionConnector[] {
    return this.list().filter(c => c.metadata.category === category);
  }

  /**
   * Gets connectors by capability
   */
  listByCapability(capability: string): TransactionConnector[] {
    return this.list().filter(c => c.capabilities.some(c => c.type === capability));
  }

  /**
   * Executes an action using the best available connector with automatic fallback
   */
  async execute(action: TransactionAction): Promise<{
    success: boolean;
    data?: unknown;
    error?: string;
    metadata?: Record<string, unknown>;
    receipts?: readonly { id: string; type: string; summary: string; metadata?: Record<string, unknown> }[];
    executionId: string;
    executionTimeMs: number;
    fallbackUsed: boolean;
    connectorId: string;
    fallbackAttempts: number;
  }> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action);

    let lastError: Error | null = null;
    let fallbackAttempts = 0;
    let connectorId: string | null = null;

    // Find all connectors that support this action
    const connectors = this.findByAction(action.actionKind);

    if (connectors.length === 0) {
      return this.createErrorResult(
        executionId,
        Date.now() - startTime,
        `No connector available for action: ${action.actionKind}`,
        0
      );
    }

    // Try each connector in priority order
    for (const connector of connectors) {
      if (!connector.isHealthy) {
        continue;
      }

      connectorId = connector.id;
      const connectorStartTime = Date.now();

      try {
        const result = await this.executeWithTimeout(connector, action);
        const executionTimeMs = Date.now() - connectorStartTime;

        if (result.success) {
          return {
            success: true,
            data: result.data,
            metadata: result.metadata,
            receipts: result.receipts,
            executionId,
            executionTimeMs,
            fallbackUsed: fallbackAttempts > 0,
            connectorId,
            fallbackAttempts,
          };
        }

        lastError = new Error(result.error?.message || 'Execution failed');
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
      }

      // Try fallback if enabled
      if (this.config.enableAutoFallback && fallbackAttempts < this.config.maxFallbackAttempts) {
        fallbackAttempts++;
        await this.delay(100 * fallbackAttempts); // Exponential backoff
        continue;
      }
      break;
    }

    // All connectors failed
    return this.createErrorResult(
      executionId,
      Date.now() - startTime,
      lastError?.message || 'All connectors failed',
      fallbackAttempts
    );
  }

  /**
   * Validates an action against available connectors
   */
  async validate(action: TransactionAction): Promise<{
    valid: boolean;
    errors: readonly { field: string; code: string; message: string; value?: unknown }[];
    warnings: readonly { field: string; code: string; message: string }[];
    supportedConnectors: string[];
  }> {
    const connectors = this.findByAction(action.actionKind);

    if (connectors.length === 0) {
      return {
        valid: false,
        errors: [{
          field: 'actionKind',
          code: 'NO_CONNECTOR',
          message: `No connector available for action: ${action.actionKind}`,
        }],
        warnings: [],
        supportedConnectors: [],
      };
    }

    const allErrors: { field: string; code: string; message: string; value?: unknown }[] = [];
    const allWarnings: { field: string; code: string; message: string }[] = [];

    for (const connector of connectors) {
      try {
        const result = await connector.validate({
          type: action.actionKind,
          actionKind: action.actionKind,
          payload: action.payload,
          metadata: action.metadata,
          context: action.context,
          compensation: action.compensation,
        });

        if (!result.valid) {
          allErrors.push(...result.errors);
        }
        allWarnings.push(...result.warnings);
      } catch (error) {
        allErrors.push({
          field: 'connector',
          code: 'VALIDATION_ERROR',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return {
      valid: allErrors.length === 0,
      errors: allErrors,
      warnings: allWarnings,
      supportedConnectors: connectors.map(c => c.id),
    };
  }

  /**
   * Gets health status for all connectors
   */
  getAllHealth(): Map<string, { healthy: boolean; lastCheck: string; error?: string }> {
    const health = new Map<string, { healthy: boolean; lastCheck: string; error?: string }>();
    for (const [id, entry] of this.connectors.entries()) {
      health.set(id, {
        healthy: entry.health.healthy,
        lastCheck: entry.health.lastCheck,
        error: entry.health.error,
      });
    }
    return health;
  }

  /**
   * Forces a health check for a specific connector
   */
  async checkHealth(id: string): Promise<ConnectorHealth | undefined> {
    const entry = this.connectors.get(id);
    if (!entry) {
      return undefined;
    }

    return this.performHealthCheck(id, entry);
  }

  /**
   * Forces health checks for all connectors
   */
  async checkAllHealth(): Promise<Map<string, ConnectorHealth>> {
    const promises = Array.from(this.connectors.keys()).map(id => this.checkHealth(id));
    await Promise.allSettled(promises);

    const health = new Map<string, ConnectorHealth>();
    for (const [id, entry] of this.connectors.entries()) {
      health.set(id, entry.health);
    }
    return health;
  }

  /**
   * Gets the underlying capability registry
   */
  getCapabilityRegistry() {
    return this.capabilityRegistry;
  }

  /**
   * Shuts down the registry
   */
  shutdown(): void {
    for (const [id, entry] of this.connectors.entries()) {
      entry.healthCheckInterval && clearInterval(entry.healthCheckInterval);
      this.healthCheckTimeouts.get(id) && clearTimeout(this.healthCheckTimeouts.get(id));
    }
    this.connectors.clear();
    this.actionPriorities.clear();
    this.capabilityRegistry.shutdown();
  }

  /**
   * Calculates priority for a connector
   */
  private calculatePriority(connector: TransactionConnector): number {
    let priority = 0;

    // Higher priority for trusted connectors
    if (connector.metadata.tags.includes('trusted')) {
      priority += 100;
    }

    // Higher priority for connectors with more capabilities
    priority += connector.capabilities.length * 10;

    // Higher priority for connectors with more supported actions
    priority += connector.supportedActions.length * 5;

    // Lower priority for deprecated
    if (connector.metadata.deprecated) {
      priority -= 1000;
    }

    return priority;
  }

  /**
   * Rebuilds action priority map
   */
  private rebuildActionPriorities(): void {
    this.actionPriorities.clear();

    for (const [id, entry] of this.connectors.entries()) {
      const connector = entry.connector;
      const priority = entry.priority;

      for (const action of connector.supportedActions) {
        const existing = this.actionPriorities.get(action) || [];
        const exists = existing.some(p => p.connectorId === id);

        if (!exists) {
          existing.push({
            actionType: action,
            connectorId: id,
            priority,
            healthWeight: 1,
          });
          this.actionPriorities.set(action, existing);
        }
      }

      // Sort by priority
      for (const [action, priorities] of this.actionPriorities.entries()) {
        priorities.sort((a, b) => b.priority - a.priority);
      }
    }
  }

  /**
   * Starts periodic health checks for a connector
   */
  private startHealthCheck(id: string): void {
    const entry = this.connectors.get(id);
    if (!entry || entry.healthCheckInterval) {
      return;
    }

    // Initial check
    void this.performHealthCheck(id, entry);

    // Periodic checks
    entry.healthCheckInterval = setInterval(() => {
      void this.performHealthCheck(id, entry);
    }, this.config.defaultHealthCheckIntervalMs);
  }

  /**
   * Performs a single health check
   */
  private async performHealthCheck(id: string, entry: ConnectorRegistryEntry): Promise<ConnectorHealth> {
    const connector = entry.connector;
    const startTime = Date.now();

    const record = (health: ConnectorHealth): ConnectorHealth => {
      const previous = entry.health;
      entry.health = health;
      if (previous.healthy !== health.healthy) {
        this.rebuildActionPriorities();
      }
      this.emit('healthChange', { id, health });
      return health;
    };

    const timeoutId = setTimeout(() => {
      record({
        healthy: false,
        lastCheck: new Date().toISOString(),
        error: 'Health check timeout',
      });
    }, this.config.healthCheckTimeoutMs);

    this.healthCheckTimeouts.set(id, timeoutId);

    try {
      const observed = await connector.healthCheck();
      clearTimeout(timeoutId);
      this.healthCheckTimeouts.delete(id);

      // `ConnectorHealth` is readonly: derive the enriched snapshot instead of
      // mutating what the connector returned.
      return record({
        ...observed,
        latencyMs: Date.now() - startTime,
      });
    } catch (error) {
      clearTimeout(timeoutId);
      this.healthCheckTimeouts.delete(id);

      return record({
        healthy: false,
        lastCheck: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Executes an action with timeout
   */
  private async executeWithTimeout(
    connector: TransactionConnector,
    action: TransactionAction
  ): Promise<ConnectorExecutionResult> {
    const actionWithTimeout: TransactionAction = {
      ...action,
      metadata: {
        id: action.metadata?.id ?? `timeout-${Date.now()}`,
        idempotencyKey: action.metadata?.idempotencyKey ?? `idem-${Date.now()}`,
        correlationId: action.metadata?.correlationId,
        traceId: action.metadata?.traceId,
        priority: action.metadata?.priority ?? 'normal',
        timeoutMs: action.metadata?.timeoutMs ?? 30_000,
        retryPolicy: action.metadata?.retryPolicy,
        compensation: action.metadata?.compensation,
      },
    };

    return connector.execute(actionWithTimeout);
  }

  /**
   * Creates an error result
   */
  private createErrorResult(
    executionId: string,
    executionTimeMs: number,
    error: string,
    fallbackAttempts: number
  ) {
    return {
      success: false,
      error,
      executionId,
      executionTimeMs,
      fallbackUsed: false,
      connectorId: '',
      fallbackAttempts,
    };
  }

  /**
   * Generates execution ID
   */
  private generateExecutionId(action: TransactionAction): string {
    const hash = createHash('sha256')
      .update(`${action.actionKind}:${action.metadata?.idempotencyKey ?? ''}:${Date.now()}`)
      .digest('hex')
      .slice(0, 16);
    return `exec_${hash}`;
  }

  /**
   * Creates a delay
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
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
        logger.error(`Error in ConnectorRegistry listener for ${event}:`, error);
      }
    });
  }

  /**
   * Registers a ValueRailAdapter for use in the transaction plane
   */
  registerValueRailAdapter(adapter: ValueRailAdapterRegistration): void {
    // Store the adapter in the capability registry for discovery
    this.capabilityRegistry.register({
      type: adapter.id,
      name: adapter.name,
      version: adapter.version || '1.0.0',
      capabilities: adapter.supportedActions,
      isHealthy: true,
      healthCheck: adapter.probeBalance
        ? async () => {
            const startedAt = Date.now();
            await adapter.probeBalance!();
            return { healthy: true, lastCheck: new Date().toISOString(), latencyMs: Date.now() - startedAt };
          }
        : undefined,
      metadata: {
        id: adapter.id,
        name: adapter.name,
        version: adapter.version || '1.0.0',
        description: adapter.description || `ValueRail adapter ${adapter.id}`,
        category: adapter.category || 'payment',
        tags: adapter.tags || [],
        author: adapter.author || 'zavorth',
        railType: adapter.railType,
        declaredFeeHint: adapter.declaredFeeHint !== undefined ? String(adapter.declaredFeeHint) : undefined,
        valueRailAdapter: true,
      },
    });
  }

  /**
   * Gets all registered ValueRailAdapters
   */
  getValueRailAdapters(): CapabilityProvider[] {
    const adapters = this.capabilityRegistry.listAll().filter(c => c.metadata?.valueRailAdapter === true);
    return adapters;
  }

  /**
   * Gets a specific ValueRailAdapter by ID
   */
  getValueRailAdapter(id: string): CapabilityProvider | undefined {
    const adapter = this.capabilityRegistry.get(id);
    if (adapter && adapter.metadata?.valueRailAdapter) {
      return adapter;
    }
    return undefined;
  }

  /**
   * Finds a ValueRailAdapter that supports a specific action
   */
  findValueRailAdapterForAction(actionKind: string, preferredAdapterId?: string): CapabilityProvider | undefined {
    if (preferredAdapterId) {
      const specific = this.getValueRailAdapter(preferredAdapterId);
      if (specific && specific.capabilities.includes(actionKind)) {
        return specific;
      }
    }

    const explicit = this.capabilityRegistry.listAll().find((adapter) =>
      adapter.metadata?.valueRailAdapter && adapter.capabilities.includes(actionKind)
    );
    if (explicit) {
      return explicit;
    }

    return undefined;
  }
}

/**
 * Singleton instance
 */
let _instance: ConnectorRegistry | null = null;

/**
 * Gets the global connector registry instance
 */
export function getConnectorRegistry(config?: Partial<{
  defaultHealthCheckIntervalMs: number;
  healthCheckTimeoutMs: number;
  autoStartHealthChecks: boolean;
  enableAutoFallback: boolean;
  maxFallbackAttempts: number;
}>): ConnectorRegistry {
  if (!_instance) {
    _instance = new ConnectorRegistry(config);
  }
  return _instance;
}

/**
 * Sets the global instance (for testing)
 */
export function setConnectorRegistry(instance: ConnectorRegistry): void {
  _instance = instance;
}

/**
 * Resets the global instance (for testing)
 */
export function resetConnectorRegistry(): void {
  if (_instance) {
    _instance.shutdown();
    _instance = null;
  }
}