import { PolicyDenialCircuitBreaker } from '../../execution/infrastructure/agent/flows/PolicyDenialCircuitBreaker.js';
import type { ToolCall } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { resolvePolicyBundle } from './policyBundle.js';

export type SessionBreakerStatus = {
  suspended: boolean;
  consecutiveDenies: number;
  totalDenies: number;
  reason: string | null;
};

export type SecuritySessionBreakerOptions = {
  consecutiveLimit?: number | null;
  sessionLimit?: number | null;
  intentBreaker?: PolicyDenialCircuitBreaker | null;
};

/**
 * Session safety breaker. Reuses the per-intent denial ledger and adds the
 * missing session-level suspension so repeated denials return control to the operator.
 */
export class SecuritySessionBreaker {
  private readonly intentBreaker: PolicyDenialCircuitBreaker;
  private readonly consecutiveLimit: number;
  private readonly sessionLimit: number;
  private consecutiveDenies = 0;
  private totalDenies = 0;
  private suspended = false;

  constructor(intentBreaker?: PolicyDenialCircuitBreaker);
  constructor(options?: SecuritySessionBreakerOptions);
  constructor(first?: PolicyDenialCircuitBreaker | SecuritySessionBreakerOptions) {
    const bundle = resolvePolicyBundle().security;
    if (first instanceof PolicyDenialCircuitBreaker) {
      this.intentBreaker = first;
      this.consecutiveLimit = bundle.consecutiveDeniesToSuspend;
      this.sessionLimit = bundle.sessionDeniesToSuspend;
    } else {
      this.intentBreaker = first?.intentBreaker || new PolicyDenialCircuitBreaker({ maxAttemptsPerIntent: 3 });
      this.consecutiveLimit = first?.consecutiveLimit ?? bundle.consecutiveDeniesToSuspend;
      this.sessionLimit = first?.sessionLimit ?? bundle.sessionDeniesToSuspend;
    }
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
    if (this.consecutiveDenies >= this.consecutiveLimit) {
      this.suspended = true;
      return this.status('repeated-policy-denial');
    }
    if (this.totalDenies >= this.sessionLimit) {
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
