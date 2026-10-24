import { logger } from '../../../logger.js';

/**
 * MCP cost cap (F7) - Hermes-style per-session ceiling.
 *
 * Every MCP tool call passes through McpRuntimeService.callTool, which
 * reserves budget here before invoking. When the ceiling is hit the call is
 * blocked with a clear, actionable error - never a silent fallback. The
 * ledger doubles as the audit trail: usage snapshots are always readable.
 */

export interface McpCostCapLimits {
  readonly maxToolCallsPerSession?: number;
  readonly maxEstimatedCostUsdPerSession?: number | null;
}

export interface McpCostUsage {
  readonly sessionId: string;
  readonly toolCalls: number;
  readonly estimatedCostUsd: number;
  readonly maxToolCallsPerSession: number;
  readonly maxEstimatedCostUsdPerSession: number | null;
}

export type McpCostReserveResult =
  | { readonly ok: true; readonly usage: McpCostUsage }
  | {
      readonly ok: false;
      readonly code: 'SESSION_TOOL_CALL_LIMIT' | 'SESSION_COST_LIMIT';
      readonly reason: string;
      readonly usage: McpCostUsage;
    };

const DEFAULT_MAX_TOOL_CALLS_PER_SESSION = 500;

type SessionLedger = { toolCalls: number; estimatedCostUsd: number };

export class McpCostCapService {
  private readonly maxToolCallsPerSession: number;
  private readonly maxEstimatedCostUsdPerSession: number | null;
  private readonly sessions = new Map<string, SessionLedger>();

  public constructor(limits: McpCostCapLimits = {}) {
    this.maxToolCallsPerSession = limits.maxToolCallsPerSession ?? DEFAULT_MAX_TOOL_CALLS_PER_SESSION;
    this.maxEstimatedCostUsdPerSession = limits.maxEstimatedCostUsdPerSession ?? null;
  }

  /**
   * Atomically checks the session budget and reserves one tool call. A
   * blocked call consumes nothing - the usage in the reason is what the
   * session stands at.
   */
  public tryReserve(
    sessionId: string,
    serverId: string,
    toolName: string,
    estimatedCostUsd = 0,
  ): McpCostReserveResult {
    const ledger = this.ledger(sessionId);

    if (ledger.toolCalls >= this.maxToolCallsPerSession) {
      const reason =
        `MCP session cost cap exceeded: session "${sessionId}" has used ${ledger.toolCalls}/${this.maxToolCallsPerSession} tool calls. `
        + `Blocked "${serverId}:${toolName}". Raise the cap in the MCP cost cap configuration or reset the session.`;
      logger.warn('[McpCostCap] Tool call blocked by the session call limit.', { sessionId, serverId, toolName });
      return { ok: false, code: 'SESSION_TOOL_CALL_LIMIT', reason, usage: this.usage(sessionId, ledger) };
    }

    if (
      this.maxEstimatedCostUsdPerSession !== null
      && ledger.estimatedCostUsd + estimatedCostUsd > this.maxEstimatedCostUsdPerSession
    ) {
      const reason =
        `MCP session cost cap exceeded: session "${sessionId}" is at $${ledger.estimatedCostUsd.toFixed(4)} of the `
        + `$${this.maxEstimatedCostUsdPerSession.toFixed(4)} ceiling and this call would cost $${estimatedCostUsd.toFixed(4)}. `
        + `Blocked "${serverId}:${toolName}". Raise the cap or reset the session.`;
      logger.warn('[McpCostCap] Tool call blocked by the session cost limit.', { sessionId, serverId, toolName });
      return { ok: false, code: 'SESSION_COST_LIMIT', reason, usage: this.usage(sessionId, ledger) };
    }

    ledger.toolCalls += 1;
    ledger.estimatedCostUsd += estimatedCostUsd;
    return { ok: true, usage: this.usage(sessionId, ledger) };
  }

  public getUsage(sessionId: string): McpCostUsage {
    return this.usage(sessionId, this.ledger(sessionId));
  }

  public resetSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  /** Audit trail: current usage of every known session. */
  public readSnapshot(): { sessions: readonly McpCostUsage[] } {
    return {
      sessions: Array.from(this.sessions.keys())
        .sort()
        .map((sessionId) => this.usage(sessionId, this.ledger(sessionId))),
    };
  }

  private ledger(sessionId: string): SessionLedger {
    let ledger = this.sessions.get(sessionId);
    if (!ledger) {
      ledger = { toolCalls: 0, estimatedCostUsd: 0 };
      this.sessions.set(sessionId, ledger);
    }
    return ledger;
  }

  private usage(sessionId: string, ledger: SessionLedger): McpCostUsage {
    return {
      sessionId,
      toolCalls: ledger.toolCalls,
      estimatedCostUsd: ledger.estimatedCostUsd,
      maxToolCallsPerSession: this.maxToolCallsPerSession,
      maxEstimatedCostUsdPerSession: this.maxEstimatedCostUsdPerSession,
    };
  }
}
