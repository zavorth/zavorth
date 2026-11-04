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
    pending(): readonly {
        id: string;
        submission: CentralProposalSubmission;
    }[];
}
/** Deterministic risk for a tier escalation — derived from the tiers, never guessed. */
export declare function escalationRisk(from: SecurityTier, to: SecurityTier): CentralRiskLevel;
/**
 * In-memory central approval ledger speaking the shared proposal contract.
 * A real, deterministic implementation for hosts that have not bound the
 * unified harness yet — swapping the binding changes nothing else, because
 * everything above this port only speaks CentralApprovalPort.
 */
export declare class InMemoryCentralApprovalPort implements CentralApprovalPort {
    private counter;
    private readonly proposals;
    private readonly listeners;
    submitProposal(submission: CentralProposalSubmission): Promise<string>;
    onDecision(handler: (decision: CentralProposalDecision) => void): () => void;
    resolve(proposalId: string, approved: boolean, resolvedBy: string, reason?: string): void;
    pending(): {
        id: string;
        submission: CentralProposalSubmission;
    }[];
}
/** The minimal surface the gateway needs to route decisions back. */
export interface ModeDecisionSink {
    decide(requestId: string, decision: {
        approved: boolean;
        actor: string;
    }): unknown;
}
export declare class ModeApprovalGateway {
    private readonly central;
    private readonly decisions;
    private readonly proposalsByRequest;
    private readonly requestsByProposal;
    private detachCentral;
    constructor(central: CentralApprovalPort, decisions: ModeDecisionSink);
    /** The submitter the switch service takes at construction. */
    readonly submitter: ModeApprovalSubmitter;
    /** Route central decisions back into the switch service. */
    attach(): () => void;
    /** Other decision consumers (authority raises, activations) register here. */
    setDecisionsSink(sink: (decision: CentralProposalDecision) => void): void;
    private decisionsSink;
    /**
     * Resolve a central proposal by ANY reference the user can see: the
     * proposal id itself, or the switch requestId shown in the /modes replies.
     * Throws INVALID_SPEC when the ref matches nothing pending.
     */
    resolveByRef(ref: string, approved: boolean, actor: string): void;
    /** Pending central proposals with the ref a user can act on. */
    pendingRefs(): readonly {
        readonly ref: string;
        readonly proposalId: string;
        readonly target: string;
        readonly kind: string;
    }[];
}
//# sourceMappingURL=ModeApprovalGateway.d.ts.map