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
  /** Display currency - USD by default, any code the user asks for. */
  readonly currency?: string;
  /** Currency units per 1 USD (how many BRL, EUR... per dollar). Default 1. */
  readonly usdRate?: number;
}

export interface McpCostUsage {
  readonly sessionId: string;
  readonly toolCalls: number;
  readonly estimatedCostUsd: number;
  readonly maxToolCallsPerSession: number;
  readonly maxEstimatedCostUsdPerSession: number | null;
}

export type McpCostReserveResult =
  | { readonly ok: true; readonly usage: McpCostUsage; readonly code?: undefined; readonly reason?: undefined }
  | {
      readonly ok: false;
      readonly code: 'SESSION_TOOL_CALL_LIMIT' | 'SESSION_COST_LIMIT';
      readonly reason: string;
      readonly usage: McpCostUsage;
    };

const DEFAULT_MAX_TOOL_CALLS_PER_SESSION = 500;

type SessionLedger = { toolCalls: number; estimatedCostUsd: number };

export class McpCostCapService {
  private readonly sessions = new Map<string, SessionLedger>();
  private maxToolCallsPerSession: number;
  private maxEstimatedCostUsdPerSession: number | null;
  private currency: string;
  private usdRate: number;

  public constructor(limits: McpCostCapLimits = {}) {
    this.maxToolCallsPerSession = limits.maxToolCallsPerSession ?? DEFAULT_MAX_TOOL_CALLS_PER_SESSION;
    this.maxEstimatedCostUsdPerSession = limits.maxEstimatedCostUsdPerSession ?? null;
    this.currency = (limits.currency ?? 'USD').trim().toUpperCase() || 'USD';
    this.usdRate = limits.usdRate ?? 1;
  }

  /**
   * Runtime reconfiguration - how the user's own currency becomes the cap's
   * language: "change my cap to 500 reais" arrives as configure({ currency:
   * 'BRL', usdRate: 5.4, maxEstimatedCostUsdPerSession: 92.6 }). No world
   * currency table exists anywhere - the caller supplies the rate and the
   * service stays honest about what it was told.
   */
  public configure(limits: McpCostCapLimits): void {
    if (limits.maxToolCallsPerSession !== undefined) {
      this.maxToolCallsPerSession = limits.maxToolCallsPerSession;
    }
    if (limits.maxEstimatedCostUsdPerSession !== undefined) {
      this.maxEstimatedCostUsdPerSession = limits.maxEstimatedCostUsdPerSession;
    }
    if (limits.currency !== undefined) {
      this.currency = limits.currency.trim().toUpperCase() || 'USD';
    }
    if (limits.usdRate !== undefined) {
      this.usdRate = limits.usdRate;
    }
  }

  public describeLimits(): {
    maxToolCallsPerSession: number;
    maxEstimatedCostUsdPerSession: number | null;
    currency: string;
    usdRate: number;
  } {
    return {
      maxToolCallsPerSession: this.maxToolCallsPerSession,
      maxEstimatedCostUsdPerSession: this.maxEstimatedCostUsdPerSession,
      currency: this.currency,
      usdRate: this.usdRate,
    };
  }

  /** Formats a USD-canonical amount in the user's display currency. */
  public formatAmount(usd: number): string {
    return `${(usd * this.usdRate).toFixed(4)} ${this.currency}`;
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
        `MCP session cost cap exceeded: session "${sessionId}" is at ${this.formatAmount(ledger.estimatedCostUsd)} of the `
        + `${this.formatAmount(this.maxEstimatedCostUsdPerSession)} ceiling and this call would cost ${this.formatAmount(estimatedCostUsd)}. `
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
