/**
 * AgentTurnControl — orchestrator for Take the Wheel v2.
 *
 * Manages ownership transfer (takeWheel / handBack with generation bump),
 * the action barrier (mutual exclusion), the approval gate with denial
 * circuit breaker (Hermes denial_tally, threshold 3), and Ed25519 receipt
 * signing for immutable audit.
 */

import crypto from 'node:crypto';
import { AgentActionBarrier } from './AgentActionBarrier.js';
import { ApprovalSigner } from './ApprovalSigner.js';
import type {
  AgentActionDescriptor,
  ApprovalReceipt,
  TurnControlStore,
  TurnOwner,
} from './types.js';

export interface TakeWheelResult {
  generation: number;
  takenAt: string;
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

export interface AgentTurnControlOptions {
  /** Consecutive denials before circuit breaker trips (Hermes default: 3). */
  denialBreakerThreshold?: number;
  /** Approval timeout in ms; fail-closed after expiry (default: 5 min). */
  approvalTimeoutMs?: number;
  onOwnerChange?: (owner: TurnOwner) => void;
}

export class AgentTurnControl {
  readonly barrier: AgentActionBarrier;
  readonly signer: ApprovalSigner;

  constructor(
    private readonly store: TurnControlStore,
    private readonly opts: AgentTurnControlOptions = {},
  ) {
    this.barrier = new AgentActionBarrier(store);
    this.signer = new ApprovalSigner();
  }

  /**
   * Human takes the wheel: drain all in-flight agent actions, then transfer
   * ownership atomically. The generation bump invalidates stale references.
   */
  async takeWheel(): Promise<TakeWheelResult> {
    await this.barrier.drain();
    await this.store.setOwner('default', 'human');
    const generation = await this.store.incrementGeneration('default');
    this.opts.onOwnerChange?.('human');
    return { generation, takenAt: new Date().toISOString() };
  }

  /**
   * Human hands back control: ownership returns to the agent with a
   * generation bump (old references become irresolvable — OpenBot pattern)
   * and a summary of human actions for forced re-observation.
   */
  async handBack(humanDiffSummary: string | null = null): Promise<HandBackResult> {
    await this.store.setOwner('default', 'agent');
    const generation = await this.store.incrementGeneration('default');
    this.opts.onOwnerChange?.('agent');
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
    const decisionData = await Promise.race([
      this.waitForDecision(approvalId, actionDigest),
      this.sleep(timeoutMs).then(() => null),
    ]);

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
  ): Promise<{ decision: string; decidedAt: string; decidedBy: string; modifiedArgs?: Record<string, unknown> } | null> {
    return new Promise((resolve) => {
      const poll = async (): Promise<void> => {
        const decision = await this.store.consumeApproval(approvalId, digest);
        if (decision) {
          resolve(decision);
          return;
        }
        setTimeout(() => {
          void poll();
        }, 1_000);
      };
      void poll();
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
