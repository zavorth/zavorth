/**
 * Connector Plugin Types
 * 
 * Shared types for connector plugins.
 */

export interface ConnectorCapability {
  type: string;
  description: string;
}

export interface ConnectorExecutionResult {
  success: boolean;
  actionId: string;
  executionId: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  data?: Record<string, any>;
  error?: string;
  errorCode?: string;
  metadata?: Record<string, unknown>;
}

/**
 * A connector that lacks its explicit configuration refuses to run.
 * Throwing this (instead of simulating success) keeps unconfigured
 * production connectors from fabricating tokens, balances or receipts.
 */
export class ConnectorNotConfiguredError extends Error {
  readonly code = 'NOT_CONFIGURED';

  constructor(connectorId: string, missing: readonly string[]) {
    super(`NOT_CONFIGURED: ${connectorId} is not configured (missing: ${missing.join(', ')})`);
    this.name = 'ConnectorNotConfiguredError';
  }
}

export interface ConnectorValidationResult {
  valid: boolean;
  errors: Array<{ field: string; code: string; message: string }>;
  warnings: Array<{ field: string; code: string; message: string }>;
}

export interface ConnectorHealth {
  healthy: boolean;
  lastCheck: string;
  latencyMs?: number;
  error?: string;
}

export interface ConnectorMetadata {
  id: string;
  name: string;
  version: string;
  description: string;
  category: string;
  tags: string[];
  author: string;
  homepage?: string;
  documentation?: string;
  icon?: string;
  deprecated: boolean;
}

export interface PluginContext {
  config: Record<string, unknown>;
  bindCapability<TAction>(id: string, handler: (action: TAction) => Promise<unknown>): void;
}