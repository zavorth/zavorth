/**
 * Base Connector Implementation
 *
 * Abstract base class for all transaction connectors.
 * Provides common functionality for validation, execution, health checks, and compensation.
 */

import { createHash } from 'node:crypto';
import type {
  TransactionConnector,
  TransactionAction,
  ConnectorExecutionResult,
  ConnectorValidationResult,
  ConnectorHealth,
  ConnectorMetadata,
  ConnectorCapability,
  ConnectorAction,
  TransactionActionMetadata,
  TransactionActionContext,
  CompensationConfig,
  ConnectorReceipt,
  ValidationError,
  ValidationWarning,
  CompensationRecord,
  ExecutionError,
} from '../contracts/connector/TransactionConnectorContracts.js';

/** Action envelope accepted by the base connector lifecycle methods. */
export interface BaseActionInput {
  type: string;
  actionKind: string;
  payload: Record<string, unknown>;
  metadata?: TransactionActionMetadata;
  context?: TransactionActionContext;
  compensation?: CompensationConfig;
}

/** Validation rules declared for a single field of a connector payload schema. */
export interface PayloadFieldRules {
  required?: boolean;
  type?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  enum?: readonly unknown[];
}

/**
 * Abstract base connector class
 * All concrete connectors should extend this class
 */
export abstract class BaseTransactionConnector implements
  Omit<TransactionConnector, 'validate' | 'execute' | 'compensate' | 'healthCheck' | 'getMetadata'> {
  protected readonly _id: string;
  protected readonly _name: string;
  protected readonly _version: string;
  protected readonly _supportedActions: readonly string[];
  protected readonly _capabilities: readonly ConnectorCapability[];
  protected readonly _requiredCredentials: readonly string[];
  protected readonly _actions: readonly ConnectorAction[];
  protected readonly _metadata: ConnectorMetadata;

  protected _isHealthy: boolean = true;
  protected _health: ConnectorHealth = {
    healthy: true,
    lastCheck: new Date().toISOString(),
  };
  protected _lastExecutionTime: number = 0;
  protected _executionCount: number = 0;
  protected _errorCount: number = 0;

  constructor(config: BaseConnectorConfig) {
    this._id = config.id;
    this._name = config.name;
    this._version = config.version ?? '1.0.0';
    this._supportedActions = config.supportedActions;
    this._capabilities = config.capabilities ?? [];
    this._requiredCredentials = config.requiredCredentials ?? [];
    this._actions = config.actions ?? this.buildDefaultActions();
    this._metadata = this.buildMetadata(config);
  }

  // Getters
  get id(): string { return this._id; }
  get name(): string { return this._name; }
  get version(): string { return this._version; }
  get supportedActions(): readonly string[] { return this._supportedActions; }
  get capabilities(): readonly ConnectorCapability[] { return this._capabilities; }
  get requiredCredentials(): readonly string[] { return this._requiredCredentials; }
  get actions(): readonly ConnectorAction[] { return this._actions; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata { return this._metadata; }

  /**
   * Validates an action before execution
   * Override in subclasses for custom validation
   */
  async validate(action: BaseActionInput): Promise<ConnectorValidationResult> {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Validate required action
    if (!this._supportedActions.includes(action.actionKind)) {
      return {
        valid: false,
        errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported by ${this._id}` }],
        warnings: [],
      };
    }

    // Validate required credentials are available
    for (const cred of this._requiredCredentials) {
      if (!this.hasCredential(cred)) {
        return {
          valid: false,
          errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: `Required credential not available: ${cred}` }],
          warnings: [],
        };
      }
    }

    // Custom validation
    const customValidation = await this.customValidate(action);
    errors.push(...customValidation.errors);
    warnings.push(...customValidation.warnings);

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Executes an action
   * Must be implemented by subclasses
   */
  abstract execute(action: BaseActionInput): Promise<ConnectorExecutionResult>;

  /**
   * Compensates/rollbacks a previous execution
   */
  async compensate(action: BaseActionInput, result: ConnectorExecutionResult): Promise<{ success: boolean; data: { message: string } }> {
    // Default: no compensation
    return {
      success: true,
      data: { message: 'No compensation required' },
    };
  }

  /**
   * Performs a health check
   */
  async healthCheck(): Promise<ConnectorHealth> {
    try {
      const healthy = await this.performHealthCheck();
      this._isHealthy = healthy;
      this._health = {
        healthy,
        lastCheck: new Date().toISOString(),
        latencyMs: 0,
      };
      return this._health;
    } catch (error) {
      this._isHealthy = false;
      this._health = {
        healthy: false,
        lastCheck: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error),
      };
      return this._health;
    }
  }

  /**
   * Gets connector metadata
   */
  getMetadata(): ConnectorMetadata {
    return this._metadata;
  }

  /**
   * Checks if a credential is available
   * Override in subclasses for custom credential checking
   */
  protected hasCredential(credential: string): boolean {
    // Default: check environment variable
    return !!process.env[credential.toUpperCase()];
  }

  /**
   * Custom validation logic - override in subclasses
   */
  protected async customValidate(action: BaseActionInput): Promise<{
    errors: ValidationError[];
    warnings: ValidationWarning[];
  }> {
    return { errors: [], warnings: [] };
  }

  /**
   * Performs health check - override in subclasses
   */
  protected abstract performHealthCheck(): Promise<boolean>;

  /**
   * Builds default actions from supported actions
   */
  protected buildDefaultActions(): ConnectorAction[] {
    return this._supportedActions.map(action => ({
      type: action,
      description: `Execute ${action}`,
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object', properties: {} },
      requiredCredentials: this._requiredCredentials,
    }));
  }

  /**
   * Builds metadata from config
   */
  protected buildMetadata(config: BaseConnectorConfig): ConnectorMetadata {
    return {
      id: config.id,
      name: config.name,
      version: config.version ?? '1.0.0',
      description: config.description ?? '',
      category: config.category ?? 'general',
      tags: config.tags ?? [],
      author: config.author ?? 'Zavorth Team',
      homepage: config.homepage,
      documentation: config.documentation,
      icon: config.icon,
      deprecated: config.deprecated ?? false,
      replacedBy: config.replacedBy,
    };
  }

  /**
   * Generates execution ID
   */
  protected generateExecutionId(actionKind: string): string {
    return `exec_${createHash('sha256')
      .update(`${this._id}:${actionKind}:${Date.now()}`)
      .digest('hex')
      .slice(0, 16)}`;
  }

  /**
   * Creates execution result
   */
  protected createExecutionResult<T>(params: {
    success: boolean;
    actionId: string;
    data?: T;
    error?: string;
    metadata?: Record<string, unknown>;
    receipts?: readonly ConnectorReceipt[];
    compensations?: readonly CompensationRecord[];
    startTime: number;
  }): Omit<ConnectorExecutionResult<T>, 'error'> & { error?: string } {
    const completedAt = new Date().toISOString();
    const startedAt = new Date(params.startTime).toISOString();

    return {
      success: params.success,
      actionId: params.actionId,
      executionId: this.generateExecutionId('unknown'),
      startedAt,
      completedAt,
      durationMs: Date.now() - params.startTime,
      data: params.data,
      error: params.error,
      metadata: params.metadata,
      receipts: params.receipts,
      compensations: params.compensations,
    };
  }

  /**
   * Creates execution error
   */
  protected createExecutionError(code: string, message: string, recoverable: boolean = true, retryable: boolean = false, details?: Record<string, unknown>): ExecutionError {
    return {
      code,
      message,
      recoverable,
      retryable,
      details,
    };
  }

  /**
   * Creates a receipt
   */
  protected createReceipt(type: string, summary: string, metadata?: Record<string, unknown>): ConnectorReceipt {
    return {
      id: `receipt_${createHash('sha256').update(`${this._id}:${type}:${Date.now()}`).digest('hex').slice(0, 16)}`,
      type,
      summary,
      metadata,
    };
  }

  /**
   * Validates required fields in payload
   */
  protected validateRequiredFields(payload: Record<string, unknown>, requiredFields: string[]): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    for (const field of requiredFields) {
      if (payload[field] === undefined || payload[field] === null || payload[field] === '') {
        errors.push(`Required field '${field}' is missing`);
      }
    }
    return { valid: errors.length === 0, errors };
  }

  /**
   * Validates payload against schema
   */
  protected validateSchema(
    payload: Record<string, unknown>,
    schema: Record<string, PayloadFieldRules>,
  ): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    for (const [key, rules] of Object.entries(schema)) {
      const value = payload[key];

      if (rules.required && (value === undefined || value === null || value === '')) {
        errors.push(`Field '${key}' is required`);
        continue;
      }

      if (value === undefined || value === null) {
        continue;
      }

      if (rules.type && typeof value !== rules.type) {
        errors.push(`Field '${key}' must be of type ${rules.type}`);
      }

      if (rules.minLength && String(value).length < rules.minLength) {
        errors.push(`Field '${key}' must be at least ${rules.minLength} characters`);
      }

      if (rules.maxLength && String(value).length > rules.maxLength) {
        errors.push(`Field '${key}' must be at most ${rules.maxLength} characters`);
      }

      if (rules.pattern && !rules.pattern.test(String(value))) {
        errors.push(`Field '${key}' has invalid format`);
      }

      if (rules.enum && !rules.enum.includes(value)) {
        errors.push(`Field '${key}' must be one of: ${rules.enum.join(', ')}`);
      }
    }

    return { valid: errors.length === 0, errors };
  }
}

/**
 * Configuration for base connector
 */
export interface BaseConnectorConfig {
  id: string;
  name: string;
  version?: string;
  description?: string;
  category?: string;
  tags?: string[];
  author?: string;
  homepage?: string;
  documentation?: string;
  icon?: string;
  deprecated?: boolean;
  replacedBy?: string;
  supportedActions: readonly string[];
  capabilities?: readonly ConnectorCapability[];
  requiredCredentials?: readonly string[];
  actions?: readonly ConnectorAction[];
}