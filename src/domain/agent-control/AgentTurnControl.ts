/**
 * AgentTurnControl — orchestrator for Take the Wheel v2.
 *
 * Manages ownership transfer (takeWheel / handBack with generation bump),
 * dynamic agnostic turn scoping, active preemption via hierarchical
 * AbortControllers, the action barrier (mutual exclusion), shadow-mode
 * auditing, the approval gate with denial circuit breaker (Hermes
 * denial_tally, threshold 3), Ed25519 receipt signing, and the resilient
 * event-sourced bus for replay and causal traceability.
 */

import crypto from 'node:crypto';
import { AgentActionBarrier, PREEMPTED_BY_HUMAN } from './AgentActionBarrier.js';
import { AgentControlEventBus } from './AgentControlEventBus.js';
import { ApprovalSigner } from './ApprovalSigner.js';
import type { ActionCompensator, DiskMutationKind } from './ActionCompensator.js';
import type {
  AgentActionDescriptor,
  ApprovalReceipt,
  TakeWheelOptions,
  TurnControlStore,
  TurnOwner,
  TurnScope,
} from './types.js';

export interface TakeWheelResult {
  generation: number;
  takenAt: string;
  /** Owner installed by the takeover: 'shadow' (default) or 'human'. */
  owner: TurnOwner;
  /** Normalized interception scopes in force during the takeover. */
  scopes: readonly TurnScope[];
  /** In-flight actions aborted synchronously by the takeover. */
  preemptedCount: number;
  /** Fase W4: the compensated disk mutation when rollbackLastAction ran. */
  rolledBackMutation?: { kind: DiskMutationKind; absolutePath: string } | null;
}

export interface HandBackResult {
  generation: number;
  humanDiffSummary: string | null;
  handedBackAt: string;
}

export interface ApprovalGateResult {
  decision: 'approved' | 'rejected' | 'modified' | 'timeout';
  receipt: ApprovalReceipt | null;
  denialCount?: number;
  circuitBreakerTripped?: boolean;
}

export type AgentRunCancellationPort = (input: {
  runId: string;
  reason: string;
  requestedBy: string;
}) => Promise<{
  outcome: 'cancelled' | 'already_terminal' | 'not_found' | 'conflict';
  error?: string | null;
}> | {
  outcome: 'cancelled' | 'already_terminal' | 'not_found' | 'conflict';
  error?: string | null;
};

export interface AgentTurnControlOptions {
  /** Consecutive denials before circuit breaker trips (Hermes default: 3). */
  denialBreakerThreshold?: number;
  /** Approval timeout in ms; fail-closed after expiry (default: 5 min). */
  approvalTimeoutMs?: number;
  /** Resilient event bus for audit trails, shadow telemetry and replay. */
  eventBus?: AgentControlEventBus;
  /** Fase W4: compensation engine backing takeWheel({ rollbackLastAction }). */
  compensator?: ActionCompensator;
  cancelRun?: AgentRunCancellationPort;
  onOwnerChange?: (owner: TurnOwner) => void;
}

/** Canonical agent-control event types emitted on the bus. */
export const AgentControlEventTypes = {
  TurnTaken: 'agent-control.turn.taken',
  TurnHandedBack: 'agent-control.turn.handed_back',
  ShadowActionObserved: 'agent-control.shadow.action_observed',
  ActionCompensated: 'agent-control.action.compensated',
} as const;

export class AgentTurnControl {
  readonly barrier: AgentActionBarrier;
  readonly signer: ApprovalSigner;
  readonly eventBus: AgentControlEventBus;
  private cancelRun: AgentRunCancellationPort | null;

  constructor(
    private readonly store: TurnControlStore,
    private readonly opts: AgentTurnControlOptions = {},
  ) {
    const bus = opts.eventBus ?? new AgentControlEventBus();
    this.eventBus = bus;
    this.cancelRun = opts.cancelRun ?? null;
    this.barrier = new AgentActionBarrier(store, {
      onShadowAction: (entry) => {
        bus.dispatch(entry.sessionId, {
          type: AgentControlEventTypes.ShadowActionObserved,
          payload: {
            toolName: entry.toolName,
            surface: entry.surface,
            observedAt: entry.at,
          },
        });
      },
    });
    this.signer = new ApprovalSigner();
  }

  public setRunCancellation(cancelRun: AgentRunCancellationPort | null): void {
    this.cancelRun = cancelRun;
  }

  /**
   * Human takes the wheel with dynamic agnostic scoping:
   * 1. Active preemption — every in-flight action matching the scope is
   *    aborted synchronously (streams and subprocesses stop immediately,
   *    well under 10 ms) instead of waiting for passive drain.
   * 2. Drain of any remaining in-flight actions for a clean handover.
   * 3. Atomic ownership transfer with a generation bump (stale references
   *    become irresolvable). Default installs 'shadow' ownership: human
   *    commands pass and interventions are recorded as audit events; pass
   *    `shadow: false` for a hard 'human' freeze.
   */
  async takeWheel(options: TakeWheelOptions = {}): Promise<TakeWheelResult> {
    const sessionId = options.sessionId ?? 'default';
    const scopes: readonly TurnScope[] = options.scope === undefined
      ? ['all']
      : Array.isArray(options.scope)
        ? [...options.scope]
        : [options.scope];

    if (options.runId && this.cancelRun) {
      const cancellation = await this.cancelRun({
        runId: options.runId,
        reason: options.reason ?? 'Human takeover requested durable run cancellation.',
        requestedBy: 'human-operator',
      });
      if (cancellation.outcome !== 'cancelled' && cancellation.outcome !== 'already_terminal') {
        throw new Error(cancellation.error ?? `Run ${options.runId} could not be cancelled before takeover.`);
      }
    }

    const preemptedCount = this.barrier.preempt(scopes, PREEMPTED_BY_HUMAN, sessionId);
    // Scoped takeover: drain only the intercepted capability — unrelated
    // in-flight actions keep running (the agent is never frozen wholesale).
    await this.barrier.drain(sessionId, scopes);

    let rolledBackMutation: TakeWheelResult['rolledBackMutation'] = null;
    if (options.rollbackLastAction === true) {
      if (!this.opts.compensator) {
        throw new Error('AgentTurnControl.takeWheel: rollbackLastAction requires a configured ActionCompensator.');
      }
      const compensation = await this.opts.compensator.compensateLast(sessionId);
      if (compensation.record) {
        rolledBackMutation = {
          kind: compensation.record.kind,
          absolutePath: compensation.record.absolutePath,
        };
        this.eventBus.dispatch(sessionId, {
          type: AgentControlEventTypes.ActionCompensated,
          payload: {
            kind: compensation.record.kind,
            absolutePath: compensation.record.absolutePath,
            action: compensation.action,
          },
        });
      }
    }
    if (options.rollbackAll === true) {
      if (!this.opts.compensator) {
        throw new Error('AgentTurnControl.takeWheel: rollbackAll requires a configured ActionCompensator.');
      }
      const count = await this.opts.compensator.compensateAll(sessionId);
      if (count > 0) {
        this.eventBus.dispatch(sessionId, {
          type: AgentControlEventTypes.ActionCompensated,
          payload: { action: 'rollback-all', count },
        });
      }
    }

    const owner: TurnOwner = options.shadow === false ? 'human' : 'shadow';
    await this.store.setOwner(sessionId, owner);
    const generation = await this.store.incrementGeneration(sessionId);
    this.barrier.setInterceptionScope(scopes);
    this.opts.onOwnerChange?.(owner);

    this.eventBus.dispatch(sessionId, {
      type: AgentControlEventTypes.TurnTaken,
      payload: {
        owner,
        scopes: [...scopes],
        reason: options.reason ?? null,
        preemptedCount,
      },
      traceId: options.traceId,
      runId: options.runId,
    });

    return { generation, takenAt: new Date().toISOString(), owner, scopes, preemptedCount, rolledBackMutation };
  }

  /**
   * Human hands back control: ownership returns to the agent with a
   * generation bump (old references become irresolvable — OpenBot pattern),
   * the interception scope is cleared (full agent autonomy restored) and a
   * summary of human actions feeds forced re-observation.
   */
  async handBack(
    humanDiffSummary: string | null = null,
    context: { traceId?: string; runId?: string } = {},
  ): Promise<HandBackResult> {
    const sessionId = 'default';
    await this.store.setOwner(sessionId, 'agent');
    const generation = await this.store.incrementGeneration(sessionId);
    this.barrier.setInterceptionScope(null);
    this.opts.onOwnerChange?.('agent');

    this.eventBus.dispatch(sessionId, {
      type: AgentControlEventTypes.TurnHandedBack,
      payload: { humanDiffSummary },
      traceId: context.traceId,
      runId: context.runId,
    });

    return { generation, humanDiffSummary, handedBackAt: new Date().toISOString() };
  }

  /**
   * Submit a sensitive action for human approval with a denial circuit
   * breaker (3 consecutive rejections → hard-stop, Hermes denial_tally).
   * Fail-closed on timeout.
   */
  async submitForApproval(
    action: Omit<AgentActionDescriptor, 'actionDigest'>,
    sessionId: string,
  ): Promise<ApprovalGateResult> {
    const actionDigest = this.computeDigest(action);
    const descriptor: AgentActionDescriptor = { ...action, actionDigest };
    const approvalId = await this.store.insertApprovalRequest(sessionId, descriptor);

    const timeoutMs = this.opts.approvalTimeoutMs ?? 300_000;
    const decisionData = await this.waitForDecision(approvalId, actionDigest, timeoutMs);

    if (!decisionData) {
      return { decision: 'timeout', receipt: null };
    }

    const receipt = this.signReceipt(approvalId, actionDigest, decisionData);

    if (decisionData.decision === 'rejected') {
      const denialCount = await this.store.recordDenial(sessionId);
      const threshold = this.opts.denialBreakerThreshold ?? 3;
      return {
        decision: 'rejected',
        receipt,
        denialCount,
        circuitBreakerTripped: denialCount >= threshold,
      };
    }

    await this.store.resetDenials(sessionId);
    return {
      decision: decisionData.decision === 'modified' ? 'modified' : 'approved',
      receipt,
    };
  }

  private computeDigest(action: Omit<AgentActionDescriptor, 'actionDigest'>): string {
    return crypto
      .createHash('sha256')
      .update(action.toolName + JSON.stringify(action.toolArgs) + action.proposedAt)
      .digest('hex');
  }

  private signReceipt(
    approvalId: string,
    actionDigest: string,
    decisionData: { decision: string; decidedAt: string; decidedBy: string; modifiedArgs?: Record<string, unknown> },
  ): ApprovalReceipt {
    const signature = this.signer.sign(
      approvalId,
      actionDigest,
      decisionData.decision,
      decisionData.decidedAt,
    );
    return {
      approvalId,
      actionDigest,
      decision: decisionData.decision as ApprovalReceipt['decision'],
      decidedAt: decisionData.decidedAt,
      decidedBy: decisionData.decidedBy as ApprovalReceipt['decidedBy'],
      signature,
      modifiedArgs: decisionData.modifiedArgs,
    };
  }

  private waitForDecision(
    approvalId: string,
    digest: string,
    timeoutMs: number,
  ): Promise<{ decision: string; decidedAt: string; decidedBy: string; modifiedArgs?: Record<string, unknown> } | null> {
    return new Promise((resolve, reject) => {
      const deadline = Date.now() + timeoutMs;
      const poll = async (): Promise<void> => {
        try {
          const decision = await this.store.consumeApproval(approvalId, digest);
          const remainingMs = deadline - Date.now();
          if (decision && remainingMs >= 0) {
            resolve(decision);
            return;
          }
          if (remainingMs <= 0) {
            resolve(null);
            return;
          }
          setTimeout(() => {
            void poll();
          }, Math.min(1_000, remainingMs));
        } catch (error: unknown) {
          reject(error);
        }
      };
      void poll();
    });
  }
}
