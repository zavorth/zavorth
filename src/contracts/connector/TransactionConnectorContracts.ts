/**
 * Transaction Connector Contracts
 *
 * Core interfaces for the dynamic, agentic connector registry.
 * Provides capability-based discovery, health checks, auto-registration,
 * and automatic fallback without hardcoded logic.
 */

import type { ZavorthTransactionActionKind } from '../transaction/ZavorthTransactionPlaneContract.js';
import type { ZavorthTransactionConnectorMode } from '../transaction/ZavorthTransactionConnectorContract.js';
import type { ZavorthTransactionPreview } from '../transaction/ZavorthTransactionPreviewContract.js';

/**
 * Result of connector validation
 */
export interface ConnectorValidationResult {
  readonly valid: boolean;
  readonly errors: readonly ValidationError[];
  readonly warnings: readonly ValidationWarning[];
}

/**
 * Validation error
 */
export interface ValidationError {
  readonly field: string;
  readonly code: string;
  readonly message: string;
  readonly value?: unknown;
}

/**
 * Validation warning
 */
export interface ValidationWarning {
  readonly field: string;
  readonly code: string;
  readonly message: string;
}

/**
 * Result of connector execution
 */
export interface ConnectorExecutionResult<T = unknown> {
  readonly success: boolean;
  readonly actionId: string;
  readonly executionId: string;
  readonly startedAt: string;
  readonly completedAt: string;
  readonly durationMs: number;
  readonly data?: T;
  readonly error?: ExecutionError;
  readonly metadata?: Record<string, unknown>;
  readonly receipts?: readonly ConnectorReceipt[];
  readonly compensations?: readonly CompensationRecord[];
}

/**
 * Receipt from connector execution
 */
export interface ConnectorReceipt {
  readonly id: string;
  readonly type: string;
  readonly summary: string;
  readonly metadata?: Record<string, unknown>;
}

/**
 * Execution error
 */
export interface ExecutionError {
  readonly code: string;
  readonly message: string;
  readonly recoverable: boolean;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;
}

/**
 * Compensation record for rollback tracking
 */
export interface CompensationRecord {
  readonly id: string;
  readonly originalActionId: string;
  readonly compensatingAction: string;
  readonly status: 'pending' | 'completed' | 'failed';
  readonly startedAt: string;
  readonly completedAt?: string;
  readonly error?: string;
}

/**
 * Health status of a connector
 */
export interface ConnectorHealth {
  readonly healthy: boolean;
  readonly lastCheck: string;
  readonly latencyMs?: number;
  readonly error?: string;
  readonly details?: Record<string, unknown>;
}

/**
 * Capability that a connector provides
 */
export interface ConnectorCapability {
  readonly type: string;
  readonly description: string;
  readonly constraints?: Record<string, unknown>;
}

/**
 * Action that a connector can perform
 */
export interface ConnectorAction {
  readonly type: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly outputSchema: Record<string, unknown>;
  readonly requiredCredentials?: readonly string[];
}

/**
 * Core interface for all transaction connectors
 */
export interface TransactionConnector {
  /**
   * Unique identifier for this connector
   */
  readonly id: string;

  /**
   * Human-readable name
   */
  readonly name: string;

  /**
   * Version of this connector implementation
   */
  readonly version: string;

  /**
   * Action kinds this connector can handle
   * Maps to ZavorthTransactionActionKind or custom action types
   */
  readonly supportedActions: readonly string[];

  /**
   * Connector capabilities
   */
  readonly capabilities: readonly ConnectorCapability[];

  /**
   * Detailed action definitions
   */
  readonly actions: readonly ConnectorAction[];

  /**
   * Required credential types for this connector
   */
  readonly requiredCredentials: readonly string[];

  /**
   * Whether this connector is currently healthy and available
   */
  readonly isHealthy: boolean;

  /**
   * Current health status details
   */
  readonly health: ConnectorHealth;

  /**
   * Connector metadata
   */
  readonly metadata: ConnectorMetadata;

  /**
   * Validates an action before execution
   */
  validate(action: TransactionAction): Promise<ConnectorValidationResult>;

  /**
   * Executes an action
   */
  execute(action: TransactionAction): Promise<ConnectorExecutionResult>;

  /**
   * Compensates/rollbacks a previous execution
   */
  compensate(action: TransactionAction, result: ConnectorExecutionResult): Promise<ConnectorExecutionResult>;

  /**
   * Performs a health check
   */
  healthCheck(): Promise<ConnectorHealth>;

  /**
   * Gets connector metadata
   */
  getMetadata(): ConnectorMetadata;
}

/**
 * Metadata about a connector
 */
export interface ConnectorMetadata {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly author: string;
  readonly homepage?: string;
  readonly documentation?: string;
  readonly icon?: string;
  readonly deprecated?: boolean;
  readonly replacedBy?: string;
  // Value Rail Adapter extensions
  readonly railType?: string;
  readonly valueRailAdapter?: boolean;
  readonly declaredFeeHint?: string;
}

/**
 * Action to be executed by a connector
 */
export interface TransactionAction {
  readonly type: string;
  readonly actionKind: string;
  readonly payload: Record<string, unknown>;
  readonly metadata?: TransactionActionMetadata;
  readonly context?: TransactionActionContext;
  readonly compensation?: CompensationConfig;
}

/**
 * Metadata for a transaction action
 */
export interface TransactionActionMetadata {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly correlationId?: string;
  readonly traceId?: string;
  readonly priority: 'low' | 'normal' | 'high' | 'critical';
  readonly timeoutMs: number;
  readonly retryPolicy?: RetryPolicy;
  readonly compensation?: CompensationConfig;
}

/**
 * Context for transaction action execution
 */
export interface TransactionActionContext {
  readonly correlationId: string;
  readonly traceId: string;
  readonly userId?: string;
  readonly sessionId?: string;
  readonly environment: 'development' | 'staging' | 'production';
  readonly featureFlags: Record<string, boolean>;
  readonly secrets: Record<string, string>;
  readonly credentials: Record<string, unknown>;
}

/**
 * Compensation configuration for rollback
 */
export interface CompensationConfig {
  readonly enabled: boolean;
  readonly strategy: 'automatic' | 'manual' | 'saga';
  readonly maxRetries: number;
  readonly timeoutMs: number;
  readonly compensatingActions: readonly string[];
}

/**
 * Retry policy configuration
 */
export interface RetryPolicy {
  readonly maxRetries: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly backoffMultiplier: number;
  readonly retryableErrors: readonly string[];
}

/**
 * Capability registry interface for capability-based discovery
 */
export interface CapabilityRegistry {
  /**
   * Registers a capability provider
   */
  register(provider: CapabilityProvider): void;

  /**
   * Unregisters a capability provider
   */
  unregister(type: string): void;

  /**
   * Gets a provider by type
   */
  get<T extends CapabilityProvider>(type: string): T | undefined;

  /**
   * Finds all providers with a specific capability
   */
  findByCapability(capability: string): CapabilityProvider[];

  /**
   * Lists all registered providers
   */
  list(): CapabilityProvider[];

  /**
   * Checks if a capability is available
   */
  hasCapability(capability: string): boolean;
}

/**
 * Capability provider interface
 */
export interface CapabilityProvider {
  readonly type: string;
  readonly name: string;
  readonly version: string;
  readonly capabilities: readonly string[];
  readonly isHealthy: boolean;
  readonly healthCheck?: () => Promise<ConnectorHealth>;
  readonly metadata: ConnectorMetadata;
}

/**
 * Connector registry interface for transaction connectors
 */
export interface ConnectorRegistry {
  /**
   * Registers a connector
   */
  register(connector: TransactionConnector): void;

  /**
   * Unregisters a connector
   */
  unregister(id: string): void;

  /**
   * Gets a connector by ID
   */
  get(id: string): TransactionConnector | undefined;

  /**
   * Finds connectors that support a specific action
   */
  findByAction(actionType: string): TransactionConnector[];

  /**
   * Finds the best connector for an action (considers health, priority)
   */
  findBestForAction(actionType: string): TransactionConnector | null;

  /**
   * Lists all registered connectors
   */
  list(): TransactionConnector[];

  /**
   * Gets connectors by category
   */
  listByCategory(category: string): TransactionConnector[];

  /**
   * Gets connectors by capability
   */
  listByCapability(capability: string): TransactionConnector[];

  /**
   * Executes an action using the best available connector
   */
  execute(action: TransactionAction): Promise<ConnectorExecutionResult>;

  /**
   * Validates an action against available connectors
   */
  validate(action: TransactionAction): Promise<ConnectorValidationResult>;
}

/**
 * Re-export for external use
 */
export type {
  ZavorthTransactionActionKind,
  ZavorthTransactionExecutionMode,
  ZavorthValueRailType,
} from '../transaction/ZavorthTransactionPlaneContract.js';
// The two transaction-plane types are declared in their own contract modules;
// they stay re-exported here so the connector contracts barrel keeps the
// public surface it always had.
export type { ZavorthTransactionConnectorMode } from '../transaction/ZavorthTransactionConnectorContract.js';
export type { ZavorthTransactionPreview } from '../transaction/ZavorthTransactionPreviewContract.js';