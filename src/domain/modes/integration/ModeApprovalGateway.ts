/**
 * ModeApprovalGateway — bridges mode switch approvals onto the central
 * approval machinery (PLAN §18.3: the switch CONSUMES approvals).
 *
 * The switch service accepts a ModeApprovalSubmitter; this gateway provides
 * one that files every parked escalation as a central proposal using the
 * shared ConfigChangeProposal vocabulary (subsystem / target / change /
 * risk). Central decisions flow back through ModeSwitchService.decide, which
 * publishes the outcome to every surface. If the central system is down, the
 * submitter throws, the pending request rolls back, and the caller sees the
 * error — the switch never auto-approves and never half-registers.
 */
import { ModeErrorCode, ModeSpecError } from '../ModeSpec.js';
import type { ModeApprovalSubmitter } from '../ModeSwitchService.js';
import type { SecurityTier } from '../SecurityTier.js';

export type CentralRiskLevel = 'safe' | 'low' | 'medium' | 'high' | 'critical';

export interface CentralProposalSubmission {
  readonly subsystemId: string;
  readonly target: string;
  readonly change: Record<string, unknown>;
  readonly rationale: string;
  readonly expectedOutcome: string;
  readonly riskLevel: CentralRiskLevel;
  readonly proposedBy: string;
  readonly sessionId?: string;
}

export interface CentralProposalDecision {
  readonly proposalId: string;
  readonly approved: boolean;
  readonly resolvedBy: string;
  readonly reason?: string;
}

/** The port any central approval system binds to speak with modes. */
export interface CentralApprovalPort {
  submitProposal(submission: CentralProposalSubmission): Promise<string>;
  onDecision(handler: (decision: CentralProposalDecision) => void): () => void;
  /** Resolve a pending proposal by its internal id. Throws when unknown. */
  resolve(proposalId: string, approved: boolean, resolvedBy: string, reason?: string): void;
  /** Snapshot of the pending proposals. */
  pending(): readonly { id: string; submission: CentralProposalSubmission }[];
}

const TIER_RANK: Record<SecurityTier, number> = {
  'read-only': 0,
  workspace: 1,
  execute: 2,
  privileged: 3,
};

/** Deterministic risk for a tier escalation — derived from the tiers, never guessed. */
export function escalationRisk(from: SecurityTier, to: SecurityTier): CentralRiskLevel {
  const step = TIER_RANK[to] - TIER_RANK[from];
  if (step <= 0) return 'safe';
  if (to === 'privileged') return 'high';
  return step >= 2 ? 'high' : 'medium';
}

/**
 * In-memory central approval ledger speaking the shared proposal contract.
 * A real, deterministic implementation for hosts that have not bound the
 * unified harness yet — swapping the binding changes nothing else, because
 * everything above this port only speaks CentralApprovalPort.
 */
export class InMemoryCentralApprovalPort implements CentralApprovalPort {
  private counter = 0;
  private readonly proposals = new Map<
    string,
    CentralProposalSubmission & { status: 'pending' | 'approved' | 'rejected' }
  >();
  private readonly listeners = new Set<(decision: CentralProposalDecision) => void>();

  async submitProposal(submission: CentralProposalSubmission): Promise<string> {
    const id = `cap_${++this.counter}`;
    this.proposals.set(id, { ...submission, status: 'pending' });
    return id;
  }

  onDecision(handler: (decision: CentralProposalDecision) => void): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  resolve(proposalId: string, approved: boolean, resolvedBy: string, reason?: string): void {
    const proposal = this.proposals.get(proposalId);
    if (!proposal || proposal.status !== 'pending') {
      throw new Error(`INVALID_SPEC: no pending central proposal "${proposalId}"`);
    }
    proposal.status = approved ? 'approved' : 'rejected';
    const decision: CentralProposalDecision = { proposalId, approved, resolvedBy, reason };
    for (const listener of this.listeners) listener(decision);
  }

  pending(): { id: string; submission: CentralProposalSubmission }[] {
    return [...this.proposals.entries()]
      .filter(([, proposal]) => proposal.status === 'pending')
      .map(([id, proposal]) => ({ id, submission: proposal }));
  }
}

/** The minimal surface the gateway needs to route decisions back. */
export interface ModeDecisionSink {
  decide(requestId: string, decision: { approved: boolean; actor: string }): unknown;
}

export class ModeApprovalGateway {
  private readonly proposalsByRequest = new Map<string, string>();
  private readonly requestsByProposal = new Map<string, string>();
  private detachCentral: (() => void) | undefined;

  constructor(
    private readonly central: CentralApprovalPort,
    private readonly decisions: ModeDecisionSink,
  ) {}

  /** The submitter the switch service takes at construction. */
  readonly submitter: ModeApprovalSubmitter = async (pending, context) => {
    const proposalId = await this.central.submitProposal({
      subsystemId: 'modes.switch',
      target: context.to,
      change: {
        requestId: pending.requestId,
        sessionId: context.sessionId,
        from: context.from,
        to: context.to,
        fromTier: context.fromTier,
        toTier: context.toTier,
      },
      rationale: pending.reason ?? `mode switch ${context.from} -> ${context.to}`,
      expectedOutcome: `session runs under ${context.to}`,
      riskLevel: escalationRisk(
        context.fromTier as SecurityTier,
        context.toTier as SecurityTier,
      ),
      proposedBy: pending.requestedBy,
      sessionId: context.sessionId,
    });
    this.proposalsByRequest.set(pending.requestId, proposalId);
    this.requestsByProposal.set(proposalId, pending.requestId);
  };

  /** Route central decisions back into the switch service. */
  attach(): () => void {
    this.detachCentral = this.central.onDecision((decision) => {
      const requestId = this.requestsByProposal.get(decision.proposalId);
      if (!requestId) return;
      this.requestsByProposal.delete(decision.proposalId);
      this.proposalsByRequest.delete(requestId);
      try {
        this.decisions.decide(requestId, {
          approved: decision.approved,
          actor: decision.resolvedBy,
        });
      } catch {
        // The request expired or was cancelled meanwhile — fail closed, the
        // central proposal is already resolved and the state stays truthful.
      }
    });
    return () => {
      this.detachCentral?.();
      this.detachCentral = undefined;
    };
  }

  /** Other decision consumers (authority raises, activations) register here. */
  setDecisionsSink(sink: (decision: CentralProposalDecision) => void): void {
    this.decisionsSink = sink;
  }

  private decisionsSink: ((decision: CentralProposalDecision) => void) | undefined;

  /**
   * Resolve a central proposal by ANY reference the user can see: the
   * proposal id itself, or the switch requestId shown in the /modes replies.
   * Throws INVALID_SPEC when the ref matches nothing pending.
   */
  resolveByRef(ref: string, approved: boolean, actor: string): void {
    const proposalId = this.requestsByProposal.get(ref) ?? (this.proposalsByRequest.get(ref) ?? ref);
    if (!proposalId) {
      throw new ModeSpecError(ModeErrorCode.InvalidSpec, `no pending central proposal "${ref}"`);
    }
    this.central.resolve(proposalId, approved, actor);
  }

  /** Pending central proposals with the ref a user can act on. */
  pendingRefs(): readonly { readonly ref: string; readonly proposalId: string; readonly target: string; readonly kind: string }[] {
    const byRequest = [...this.proposalsByRequest.entries()].map(([requestId, proposalId]) => ({
      ref: requestId,
      proposalId,
      target: '',
      kind: 'modes.switch',
    }));
    const seen = new Set(byRequest.map((r) => r.proposalId));
    const byProposal = this.central
      .pending()
      .filter((p) => !seen.has(p.id))
      .map((p) => ({ ref: p.id, proposalId: p.id, target: p.submission.target, kind: p.submission.subsystemId }));
    return [...byRequest, ...byProposal];
  }
}
