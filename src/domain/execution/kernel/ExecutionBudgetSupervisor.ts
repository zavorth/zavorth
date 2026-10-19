import type { ExecutionBudgetSpec } from '../budget/ExecutionBudgetSpec.js';
import type { PhysicalActivityEvidence } from '../budget/PhysicalActivityProbe.js';
import { evaluatePhysicalActivity } from '../budget/PhysicalActivityProbe.js';

/**
 * ExecutionBudgetSupervisor (Phase P7.b revised) — replaces the
 * BudgetNegotiationService. Pure, deterministic, ZERO LLM calls: the
 * supervisor never asks permission for time. A process that keeps
 * producing output (or visibly burning CPU) runs until it concludes; the
 * ONLY automatic stop is silence beyond the budget's idleTimeoutMs (stall
 * kill); the user cancels through the cancel port whenever they decide.
 */

export interface ExecutionBudgetSession {
  readonly executionId: string;
  readonly agentId: string;
  readonly spec: ExecutionBudgetSpec;
  /** Epoch ms when the session opened. */
  readonly openedAt: number;
  /** Set when the user cancels — the cancellation port, never an agent decision. */
  readonly cancelledAt: number | null;
  readonly cancelReason: string | null;
}

export type BudgetSupervisorAction = 'continue' | 'stall-kill' | 'wall-clock-stop' | 'cancelled';

export interface BudgetSupervisorVerdict {
  readonly action: BudgetSupervisorAction;
  /** One-sentence audit receipt of WHY. */
  readonly reason: string;
}

export interface ExecutionBudgetSupervisorRuntime {
  /** Injectable clock in epoch ms so Jest stays fully deterministic. */
  readonly now?: () => number;
}

export interface OpenBudgetSessionInput {
  readonly executionId: string;
  readonly agentId: string;
  readonly spec: ExecutionBudgetSpec;
}

export interface CancelInput {
  readonly executionId: string;
  readonly reason: string;
}

export class ExecutionBudgetSupervisor {
  private readonly now: () => number;
  private readonly sessions = new Map<string, ExecutionBudgetSession>();

  constructor(runtime: ExecutionBudgetSupervisorRuntime = {}) {
    this.now = runtime.now ?? (() => Date.now());
  }

  /** Opens one supervised execution. Re-opening an execution is fail-closed. */
  public openSession(input: OpenBudgetSessionInput): ExecutionBudgetSession {
    const executionId = String(input.executionId || '').trim();
    const agentId = String(input.agentId || '').trim();
    if (!executionId || !agentId) {
      throw new Error('[ExecutionBudgetSupervisor] executionId and agentId are required; fail-closed');
    }
    if (this.sessions.has(executionId)) {
      throw new Error(`[ExecutionBudgetSupervisor] execution '${executionId}' is already supervised; fail-closed`);
    }
    const session: ExecutionBudgetSession = {
      executionId,
      agentId,
      spec: input.spec,
      openedAt: this.now(),
      cancelledAt: null,
      cancelReason: null,
    };
    this.sessions.set(executionId, session);
    return session;
  }

  /**
   * The user cancellation port (SIGINT, UI button, chat "pare"): records
   * the intent so the next evaluation returns 'cancelled'. Unknown
   * executions return false — nothing is invented.
   */
  public cancel(input: CancelInput): boolean {
    const executionId = String(input.executionId || '').trim();
    const reason = String(input.reason || '').trim();
    const session = this.sessions.get(executionId);
    if (!session || session.cancelledAt !== null) {
      return false;
    }
    this.sessions.set(executionId, {
      ...session,
      cancelledAt: this.now(),
      cancelReason: reason || 'cancelled by user',
    });
    return true;
  }

  /**
   * The single policy evaluation, driven by black-box evidence from the
   * PhysicalActivityProbe: active evidence -> continue; silence beyond
   * idleTimeoutMs -> stall-kill; an opt-in wall-clock ceiling that is
   * present on the spec -> wall-clock-stop; a user cancellation (recorded
   * through cancel()) -> cancelled. Every outcome carries a one-sentence
   * audit receipt.
   */
  public evaluate(executionId: string, evidence: PhysicalActivityEvidence): BudgetSupervisorVerdict {
    const session = this.sessions.get(String(executionId || '').trim());
    if (!session) {
      throw new Error(`[ExecutionBudgetSupervisor] unknown execution '${executionId}'; fail-closed`);
    }
    if (session.cancelledAt !== null) {
      return { action: 'cancelled', reason: `cancelled by user: ${session.cancelReason}` };
    }
    const now = this.now();
    const activity = evaluatePhysicalActivity(evidence, {
      now,
      silenceThresholdMs: session.spec.idleTimeoutMs,
    });
    if (!activity.active) {
      return {
        action: 'stall-kill',
        reason: `no physical activity beyond the ${session.spec.idleTimeoutMs}ms idle budget: ${activity.reason}`,
      };
    }
    if (session.spec.maxWallClockMs !== undefined) {
      const elapsed = now - session.openedAt;
      if (elapsed >= session.spec.maxWallClockMs) {
        return {
          action: 'wall-clock-stop',
          reason: `opt-in wall-clock ceiling of ${session.spec.maxWallClockMs}ms reached after ${elapsed}ms (user policy, not a stall)`,
        };
      }
    }
    return { action: 'continue', reason: activity.reason };
  }

  /** Releases a finished execution from supervision. */
  public closeSession(executionId: string): boolean {
    return this.sessions.delete(String(executionId || '').trim());
  }

  /** Read seam for consumers that need the session facts (agentId, spec). */
  public sessionOf(executionId: string): ExecutionBudgetSession | null {
    return this.sessions.get(String(executionId || '').trim()) ?? null;
  }

  /** Deterministic listing for observability. */
  public listExecutions(): readonly string[] {
    return [...this.sessions.keys()].sort((left, right) => left.localeCompare(right));
  }
}
