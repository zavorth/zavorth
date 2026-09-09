import { PolicyDenialCircuitBreaker } from '../runtime/agent/PolicyDenialCircuitBreaker.js';
import type { ToolCall } from '../providers/ILlmProvider.js';

export type SessionBreakerStatus = {
  suspended: boolean;
  consecutiveDenies: number;
  totalDenies: number;
  reason: string | null;
};

const CONSECUTIVE_LIMIT = 3;
const SESSION_LIMIT = 20;

/**
 * Session safety breaker. Reuses the per-intent denial ledger and adds the
 * missing session-level suspension so repeated denials return control to the operator.
 */
export class SecuritySessionBreaker {
  private readonly intentBreaker: PolicyDenialCircuitBreaker;
  private consecutiveDenies = 0;
  private totalDenies = 0;
  private suspended = false;

  constructor(intentBreaker?: PolicyDenialCircuitBreaker) {
    this.intentBreaker = intentBreaker || new PolicyDenialCircuitBreaker({ maxAttemptsPerIntent: 3 });
  }

  public recordAllowed(): SessionBreakerStatus {
    this.consecutiveDenies = 0;
    return this.status(null);
  }

  public recordDenied(input: { toolName: string; rule: string; reason?: string }): SessionBreakerStatus {
    const toolCall: ToolCall = {
      id: `policy-${Date.now()}`,
      name: input.toolName,
      arguments: {},
    };
    this.intentBreaker.recordDeniedToolCall({ toolCall, reason: input.reason || input.rule });
    this.consecutiveDenies += 1;
    this.totalDenies += 1;
    if (this.consecutiveDenies >= CONSECUTIVE_LIMIT) {
      this.suspended = true;
      return this.status('repeated-policy-denial');
    }
    if (this.totalDenies >= SESSION_LIMIT) {
      this.suspended = true;
      return this.status('session-denial-budget-exhausted');
    }
    return this.status(null);
  }

  public isSuspended(): boolean {
    return this.suspended;
  }

  public status(reason: string | null): SessionBreakerStatus {
    return {
      suspended: this.suspended,
      consecutiveDenies: this.consecutiveDenies,
      totalDenies: this.totalDenies,
      reason,
    };
  }

  public reset(): void {
    this.consecutiveDenies = 0;
    this.totalDenies = 0;
    this.suspended = false;
  }
}
