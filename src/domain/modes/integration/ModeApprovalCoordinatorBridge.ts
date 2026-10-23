/**
 * ModeApprovalCoordinatorBridge — connects mode system proposals to the
 * channel approval rendering system (PLAN §18.3).
 *
 * When a mode switch, authority raise, or mode activation is filed
 * centrally, this bridge registers it as a pending approval in the
 * ApprovalCoordinator — the SAME coordinator that renders task
 * approvals as inline buttons (via SurfaceCapabilityGate) on channels
 * that support them. The ref is the user-visible switch requestId,
 * so /modes approve <ref> and the coordinator approve(ref) both
 * resolve the same proposal.
 *
 * The bridge is CHANNEL-AGNOSTIC: it only speaks the coordinator
 * registerPendingApproval contract. The coordinator decides HOW to
 * render (buttons, numbered text, none) based on the surface
 * capability detection — no channel-specific logic here.
 */
import type {
  CentralApprovalPort,
  CentralProposalSubmission,
  CentralProposalDecision,
} from './ModeApprovalGateway.js';

/** The ApprovalCoordinator contract this bridge needs. */
export interface ApprovalCoordinatorBridgePort {
  registerPendingApproval(input: {
    sessionId: string;
    ref: string;
    title?: string | null;
    reason?: string | null;
    risk?: string | null;
  }): { leaderRef: string; isDuplicate: boolean };
  approve(ref: string, options?: { resolvedBy?: string }): Promise<unknown>;
  reject(ref: string, options?: { reason?: string }): Promise<unknown>;
}

/**
 * Adapts the mode system CentralApprovalPort to the ApprovalCoordinator.
 * Proposals filed by the mode system become pending approvals visible
 * in /approvals and rendered with the surface capability system.
 */
export class ModeApprovalCoordinatorBridge implements CentralApprovalPort {
  private counter = 0;
  private readonly proposals = new Map<
    string,
    { ref: string; submission: CentralProposalSubmission; status: 'pending' | 'approved' | 'rejected' }
  >();
  private readonly listeners = new Set<(decision: CentralProposalDecision) => void>();

  constructor(private readonly coordinator: ApprovalCoordinatorBridgePort) {}

  async submitProposal(submission: CentralProposalSubmission): Promise<string> {
    const id = `cap_${++this.counter}`;
    const ref = (submission.change as { requestId?: string }).requestId ?? id;
    this.proposals.set(id, { ref, submission, status: 'pending' });
    // Register in the coordinator: the mode proposal now appears in
    // /approvals and renders via surface capability detection.
    this.coordinator.registerPendingApproval({
      sessionId: submission.sessionId ?? '',
      ref,
      title: `Mode: ${submission.subsystemId} -> ${submission.target}`,
      reason: submission.rationale,
      risk: submission.riskLevel,
    });
    return id;
  }

  onDecision(handler: (decision: CentralProposalDecision) => void): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  /** Resolve by the user-visible ref (requestId) or the internal proposal id. */
  resolveByRef(ref: string, approved: boolean, actor: string): void {
    const entry = [...this.proposals.entries()].find(([, p]) => p.ref === ref || [...this.proposals.entries()].some(([id]) => id === ref));
    if (!entry || entry[1].status !== 'pending') {
      throw new Error(`INVALID_SPEC: no pending central proposal "${ref}"`);
    }
    entry[1].status = approved ? 'approved' : 'rejected';
    // Resolve in the coordinator too — dismisses the rendered approval.
    if (approved) {
      void this.coordinator.approve(ref, { resolvedBy: actor }).catch(() => undefined);
    } else {
      void this.coordinator.reject(ref, { reason: 'rejected via /modes' }).catch(() => undefined);
    }
    // Notify mode system listeners.
    const proposalId = entry[0];
    for (const listener of this.listeners) {
      listener({ proposalId, approved, resolvedBy: actor });
    }
  }

  pending(): { id: string; submission: CentralProposalSubmission }[] {
    return [...this.proposals.entries()]
      .filter(([, p]) => p.status === 'pending')
      .map(([id, p]) => ({ id, submission: p.submission }));
  }
}