import {
  consumeOperation,
  createGrant,
  effectiveGrantStatus,
  type GovernedGrant,
} from '../../governance/grants/GrantKernel.js';
import { parseExecutionBudgetSpec } from '../budget/ExecutionBudgetSpec.js';
import type { ExecutionBudgetSpec } from '../budget/ExecutionBudgetSpec.js';

/**
 * BudgetNegotiationService (Phase P7.b.1) — the lean budget kernel.
 *
 * Built ON the GrantKernel (P0.5) instead of beside it: every budgeted
 * execution opens a governed grant whose maxOperations IS the extension
 * cap, so a runaway extension loop is mathematically impossible — the
 * kernel flips the grant to 'exhausted' and every further request
 * fail-closes with a durable, one-sentence receipt. Zero surveillance,
 * zero sentiment: integers decide.
 */

export interface BudgetSession {
  readonly executionId: string;
  readonly agentId: string;
  readonly spec: ExecutionBudgetSpec;
  readonly grant: GovernedGrant;
  readonly openedAt: string;
}

export interface BudgetExtensionReceipt {
  readonly receiptId: string;
  readonly executionId: string;
  readonly agentId: string;
  /** 1-based when granted; 0 when denied. */
  readonly extensionNumber: number;
  readonly status: 'granted' | 'denied';
  /** Fixed step when granted; 0 when denied. */
  readonly grantedMs: number;
  readonly grantedAt: string;
  readonly remainingExtensions: number;
  /** One-sentence audit receipt. */
  readonly reason: string;
}

export interface BudgetExtensionOutcome {
  /** Advanced session when granted; the same session when denied. */
  readonly session: BudgetSession;
  readonly receipt: BudgetExtensionReceipt;
}

export interface BudgetNegotiationServiceRuntime {
  readonly now?: () => Date;
}

export interface OpenBudgetSessionInput {
  readonly executionId: string;
  readonly agentId: string;
  readonly spec: ExecutionBudgetSpec;
}

const GRANT_TTL_MARGIN_MS = 60_000;
const DENIED_EXTENSION_NUMBER = 0;

export class BudgetNegotiationService {
  private readonly now: () => Date;

  constructor(runtime: BudgetNegotiationServiceRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
  }

  /**
   * Opens one budgeted execution. The grant carries maxOperations =
   * spec.maxExtensions (when >= 1), so the kernel itself enforces the
   * ceiling; the service layer mirrors the check as defense in depth.
   */
  public openBudgetSession(input: OpenBudgetSessionInput): BudgetSession {
    const spec = parseExecutionBudgetSpec(input.spec);
    if (!spec) {
      throw new Error('[BudgetNegotiationService] invalid ExecutionBudgetSpec; fail-closed');
    }
    const executionId = String(input.executionId || '').trim();
    const agentId = String(input.agentId || '').trim();
    if (!executionId || !agentId) {
      throw new Error('[BudgetNegotiationService] executionId and agentId are required; fail-closed');
    }
    const grant = createGrant(
      {
        domain: 'external-agents',
        principal: agentId,
        capability: `budget:${executionId}`,
        budget: {
          // Extensions are counted operations, never money: the cap is
          // maxOperations (the mathematical armor), not a spend ceiling.
          limitAmount: Number.POSITIVE_INFINITY,
          currency: 'OPS',
          ...(spec.maxExtensions >= 1 ? { maxOperations: spec.maxExtensions } : {}),
        },
        ttlMs: spec.timeoutMs + spec.maxExtensions * spec.extensionStepMs + GRANT_TTL_MARGIN_MS,
        grantedBy: 'budget-negotiation-service',
        grantId: `budget-${executionId}`,
      },
      this.now(),
    );
    return { executionId, agentId, spec, grant, openedAt: this.now().toISOString() };
  }

  /** True while the mathematical ceiling and the grant status both allow one more step-up. */
  public canRequestExtension(session: BudgetSession): boolean {
    const granted = session.grant.budget.usedOperations ?? 0;
    return (
      session.spec.maxExtensions > 0 &&
      granted < session.spec.maxExtensions &&
      effectiveGrantStatus(session.grant, this.now()) === 'active'
    );
  }

  /**
   * Requests one extension. Granted receipts advance the session and add
   * the fixed step to the effective wall clock; denied receipts carry a
   * one-sentence reason and never mutate the session.
   */
  public requestExtension(session: BudgetSession): BudgetExtensionOutcome {
    const now = this.now();
    if (session.spec.maxExtensions === 0) {
      return {
        session,
        receipt: deniedReceipt(session, now, 'no extensions allowed by the budget policy (maxExtensions=0)'),
      };
    }
    const status = effectiveGrantStatus(session.grant, now);
    if (status !== 'active') {
      return {
        session,
        receipt: deniedReceipt(session, now, `budget grant is ${status}; fail-closed`),
      };
    }
    const used = session.grant.budget.usedOperations ?? 0;
    if (used >= session.spec.maxExtensions) {
      return {
        session,
        receipt: deniedReceipt(
          session,
          now,
          `mathematical extension ceiling reached (${session.spec.maxExtensions}); fail-closed`,
        ),
      };
    }

    const nextGrant = consumeOperation(session.grant, { amount: 0, now });
    const extensionNumber = nextGrant.budget.usedOperations ?? 0;
    const nextSession: BudgetSession = { ...session, grant: nextGrant };
    return {
      session: nextSession,
      receipt: {
        receiptId: `budget-ext-${session.executionId}-${extensionNumber}`,
        executionId: session.executionId,
        agentId: session.agentId,
        extensionNumber,
        status: 'granted',
        grantedMs: session.spec.extensionStepMs,
        grantedAt: now.toISOString(),
        remainingExtensions: session.spec.maxExtensions - extensionNumber,
        reason: `extension ${extensionNumber} of ${session.spec.maxExtensions} granted (+${session.spec.extensionStepMs}ms wall clock)`,
      },
    };
  }

  /** Effective wall clock: initial timeout plus every granted step. */
  public effectiveWallClockMs(session: BudgetSession): number {
    const granted = session.grant.budget.usedOperations ?? 0;
    return session.spec.timeoutMs + granted * session.spec.extensionStepMs;
  }
}

function deniedReceipt(session: BudgetSession, now: Date, reason: string): BudgetExtensionReceipt {
  const granted = session.grant.budget.usedOperations ?? 0;
  return {
    receiptId: `budget-ext-${session.executionId}-${DENIED_EXTENSION_NUMBER}`,
    executionId: session.executionId,
    agentId: session.agentId,
    extensionNumber: DENIED_EXTENSION_NUMBER,
    status: 'denied',
    grantedMs: 0,
    grantedAt: now.toISOString(),
    remainingExtensions: Math.max(0, session.spec.maxExtensions - granted),
    reason,
  };
}
