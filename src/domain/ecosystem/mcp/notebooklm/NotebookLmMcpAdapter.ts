/**
 * Isolated Google NotebookLM MCP Adapter
 *
 * Implements an agnostic, resilient bridge to Google NotebookLM.
 * Adheres to zero vendor lock-in: includes an integrated circuit breaker that
 * automatically fails-safe and delegates to the local MNEMOS Codex engine
 * whenever the remote service is unavailable, unauthenticated, or failing.
 */

import { logger } from '../../../../logger.js';
import type { MnemosMcpServer, McpToolCallResult } from '../native/MnemosMcpServer.js';
import type { McpToolDefinition } from '../../../../contracts/codex/CodexMcpContracts.js';

export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface INotebookLmRemoteClient {
  readonly isConfigured: () => boolean;
  readonly executeTool: (
    toolName: string,
    args: Record<string, unknown>
  ) => Promise<McpToolCallResult>;
}

export interface NotebookLmAdapterOptions {
  readonly remoteClient?: INotebookLmRemoteClient;
  readonly localServer: MnemosMcpServer;
  readonly failureThreshold?: number;
  readonly resetTimeoutMs?: number;
  readonly fallbackToLocal?: boolean;
}

export interface NotebookLmAdapterMetrics {
  readonly totalRequests: number;
  readonly remoteRequests: number;
  readonly fallbackRequests: number;
  readonly consecutiveFailures: number;
  readonly circuitState: CircuitBreakerState;
  readonly lastFailureTime: string | null;
  readonly lastFailureReason: string | null;
}

export class NotebookLmMcpAdapter {
  private readonly remoteClient?: INotebookLmRemoteClient;
  private readonly localServer: MnemosMcpServer;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly fallbackToLocal: boolean;

  private circuitState: CircuitBreakerState = 'CLOSED';
  private consecutiveFailures = 0;
  private lastFailureTimestamp = 0;
  private lastFailureReason: string | null = null;
  private totalRequests = 0;
  private remoteRequests = 0;
  private fallbackRequests = 0;

  public constructor(options: NotebookLmAdapterOptions) {
    this.remoteClient = options.remoteClient;
    this.localServer = options.localServer;
    this.failureThreshold = options.failureThreshold ?? 3;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30000;
    this.fallbackToLocal = options.fallbackToLocal ?? true;
  }

  public getToolDefinitions(): readonly McpToolDefinition[] {
    return this.localServer.getToolDefinitions();
  }

  public async executeTool(name: string, args: Record<string, unknown> = {}): Promise<McpToolCallResult> {
    this.totalRequests += 1;
    this.checkCircuitHealth();

    const shouldUseRemote =
      this.remoteClient &&
      this.remoteClient.isConfigured() &&
      this.circuitState !== 'OPEN';

    if (shouldUseRemote && this.remoteClient) {
      try {
        this.remoteRequests += 1;
        const result = await this.remoteClient.executeTool(name, args);
        this.onSuccess();
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.onFailure(message);

        if (!this.fallbackToLocal) {
          return {
            content: [{ type: 'text', text: `Remote NotebookLM failed: ${message}` }],
            isError: true,
          };
        }

        logger.warn(
          `[NotebookLmMcpAdapter] Remote call failed (${message}). Failing-safe to local MNEMOS Codex.`
        );
      }
    }

    // Local fallback path
    this.fallbackRequests += 1;
    const localResult = await this.localServer.executeTool(name, args);
    return {
      ...localResult,
      content: [
        ...localResult.content,
        ...(shouldUseRemote
          ? [{ type: 'text' as const, text: `[Notice: Executed via local MNEMOS Codex fallback]` }]
          : []),
      ],
    };
  }

  public getMetrics(): NotebookLmAdapterMetrics {
    this.checkCircuitHealth();
    return {
      totalRequests: this.totalRequests,
      remoteRequests: this.remoteRequests,
      fallbackRequests: this.fallbackRequests,
      consecutiveFailures: this.consecutiveFailures,
      circuitState: this.circuitState,
      lastFailureTime: this.lastFailureTimestamp > 0 ? new Date(this.lastFailureTimestamp).toISOString() : null,
      lastFailureReason: this.lastFailureReason,
    };
  }

  public resetCircuit(): void {
    this.circuitState = 'CLOSED';
    this.consecutiveFailures = 0;
    this.lastFailureTimestamp = 0;
    this.lastFailureReason = null;
  }

  private checkCircuitHealth(): void {
    if (this.circuitState === 'OPEN') {
      const elapsed = Date.now() - this.lastFailureTimestamp;
      if (elapsed >= this.resetTimeoutMs) {
        this.circuitState = 'HALF_OPEN';
      }
    }
  }

  private onSuccess(): void {
    if (this.circuitState === 'HALF_OPEN') {
      this.resetCircuit();
    } else {
      this.consecutiveFailures = 0;
    }
  }

  private onFailure(reason: string): void {
    this.consecutiveFailures += 1;
    this.lastFailureTimestamp = Date.now();
    this.lastFailureReason = reason;

    if (this.circuitState === 'HALF_OPEN' || this.consecutiveFailures >= this.failureThreshold) {
      this.circuitState = 'OPEN';
      logger.warn(
        `[NotebookLmMcpAdapter] Circuit breaker TRIPPED to OPEN (${this.consecutiveFailures} consecutive failures).`
      );
    }
  }
}
