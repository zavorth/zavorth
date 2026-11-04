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
const TIER_RANK = {
    'read-only': 0,
    workspace: 1,
    execute: 2,
    privileged: 3,
};
/** Deterministic risk for a tier escalation — derived from the tiers, never guessed. */
export function escalationRisk(from, to) {
    const step = TIER_RANK[to] - TIER_RANK[from];
    if (step <= 0)
        return 'safe';
    if (to === 'privileged')
        return 'high';
    return step >= 2 ? 'high' : 'medium';
}
/**
 * In-memory central approval ledger speaking the shared proposal contract.
 * A real, deterministic implementation for hosts that have not bound the
 * unified harness yet — swapping the binding changes nothing else, because
 * everything above this port only speaks CentralApprovalPort.
 */
export class InMemoryCentralApprovalPort {
    counter = 0;
    proposals = new Map();
    listeners = new Set();
    async submitProposal(submission) {
        const id = `cap_${++this.counter}`;
        this.proposals.set(id, { ...submission, status: 'pending' });
        return id;
    }
    onDecision(handler) {
        this.listeners.add(handler);
        return () => this.listeners.delete(handler);
    }
    resolve(proposalId, approved, resolvedBy, reason) {
        const proposal = this.proposals.get(proposalId);
        if (!proposal || proposal.status !== 'pending') {
            throw new Error(`INVALID_SPEC: no pending central proposal "${proposalId}"`);
        }
        proposal.status = approved ? 'approved' : 'rejected';
        const decision = { proposalId, approved, resolvedBy, reason };
        for (const listener of this.listeners)
            listener(decision);
    }
    pending() {
        return [...this.proposals.entries()]
            .filter(([, proposal]) => proposal.status === 'pending')
            .map(([id, proposal]) => ({ id, submission: proposal }));
    }
}
export class ModeApprovalGateway {
    central;
    decisions;
    proposalsByRequest = new Map();
    requestsByProposal = new Map();
    detachCentral;
    constructor(central, decisions) {
        this.central = central;
        this.decisions = decisions;
    }
    /** The submitter the switch service takes at construction. */
    submitter = async (pending, context) => {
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
            riskLevel: escalationRisk(context.fromTier, context.toTier),
            proposedBy: pending.requestedBy,
            sessionId: context.sessionId,
        });
        this.proposalsByRequest.set(pending.requestId, proposalId);
        this.requestsByProposal.set(proposalId, pending.requestId);
    };
    /** Route central decisions back into the switch service. */
    attach() {
        this.detachCentral = this.central.onDecision((decision) => {
            const requestId = this.requestsByProposal.get(decision.proposalId);
            if (!requestId)
                return;
            this.requestsByProposal.delete(decision.proposalId);
            this.proposalsByRequest.delete(requestId);
            try {
                this.decisions.decide(requestId, {
                    approved: decision.approved,
                    actor: decision.resolvedBy,
                });
            }
            catch {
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
    setDecisionsSink(sink) {
        this.decisionsSink = sink;
    }
    decisionsSink;
    /**
     * Resolve a central proposal by ANY reference the user can see: the
     * proposal id itself, or the switch requestId shown in the /modes replies.
     * Throws INVALID_SPEC when the ref matches nothing pending.
     */
    resolveByRef(ref, approved, actor) {
        const proposalId = this.requestsByProposal.get(ref) ?? (this.proposalsByRequest.get(ref) ?? ref);
        if (!proposalId) {
            throw new ModeSpecError(ModeErrorCode.InvalidSpec, `no pending central proposal "${ref}"`);
        }
        this.central.resolve(proposalId, approved, actor);
    }
    /** Pending central proposals with the ref a user can act on. */
    pendingRefs() {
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
//# sourceMappingURL=ModeApprovalGateway.js.map