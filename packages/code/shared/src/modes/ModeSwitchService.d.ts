import type { ModeResolver } from './ModeResolver.js';
import { ModePolicyComposer, type ApprovalPolicy, type SandboxPolicy, type WorkspacePolicy } from './ModePolicyComposer.js';
import type { SecurityTier } from './SecurityTier.js';
import type { ModeEventBus } from './ModeEventBus.js';
import type { SessionModeStore } from './SessionModeStore.js';
import type { ModeApprovalDecision, ModeCommand, ModeState, ModeSwitchResult, PendingSwitchView } from './ModeState.js';
/** Per-session policy inputs the composer needs (provided by the host). */
export interface SessionPolicies {
    readonly userAuthority: {
        readonly ceiling: SecurityTier;
    };
    readonly workspace?: WorkspacePolicy;
    readonly sandbox?: SandboxPolicy;
    readonly approval?: ApprovalPolicy;
    /** How long a pending approval may sit before it expires (§12.7). */
    readonly approvalTtlMs?: number;
}
export interface ModePolicyProvider {
    policiesFor(sessionId: string): SessionPolicies;
}
export declare const DEFAULT_APPROVAL_TTL_MS: number;
/** Context the approval submitter needs to file the right central proposal. */
export interface ModeApprovalSubmitterContext {
    readonly sessionId: string;
    readonly from: string;
    readonly to: string;
    readonly fromTier: string;
    readonly toTier: string;
}
/**
 * Port the host binds to a central approval system. When the switch service
 * parks an escalation as pending approval, this submitter files it — its
 * failure rolls the pending back and propagates (atomic, fail-closed).
 */
export type ModeApprovalSubmitter = (pending: PendingSwitchView, context: ModeApprovalSubmitterContext) => Promise<void>;
export declare class ModeSwitchService {
    private readonly resolver;
    private readonly composer;
    private readonly bus;
    private readonly store;
    private readonly policies;
    private readonly approvalSubmitter;
    private requestCounter;
    private readonly requests;
    private readonly idempotent;
    /** Sessions this service has written to — expiry and scans iterate this. */
    private readonly sessions;
    /** Rate limit: recent switch timestamps per session. */
    private readonly recentSwitches;
    constructor(deps: {
        resolver: ModeResolver;
        composer: ModePolicyComposer;
        bus: ModeEventBus;
        store: SessionModeStore;
        policies: ModePolicyProvider;
        /** Central approval binding; without it, approvals stay in-domain. */
        approvalSubmitter?: ModeApprovalSubmitter;
    });
    /** First binding — no transition rules, publishes activation. */
    activate(sessionId: string, modeId: string, options?: {
        pinnedVersion?: number;
        actor: string;
        reason?: string;
    }): ModeState;
    /**
     * Request a switch. Outcome is pending-approval, staged, or committed —
     * never a silent mutation: the actual change lands at the turn boundary.
     */
    requestSwitch(command: ModeCommand): Promise<ModeSwitchResult>;
    /** Resolve a pending approval — approve stages, reject cancels (§14.2). */
    decide(requestId: string, decision: ModeApprovalDecision): ModeSwitchResult;
    /** Cancel a staged/pending switch. */
    cancel(sessionId: string, actor: string): ModeSwitchResult;
    /**
     * Commit the staged switch — called by the runtime at the turn boundary
     * (§12.5). Idempotent: nothing staged, nothing happens.
     */
    applyPendingAtTurnBoundary(sessionId: string): ModeState;
    getState(sessionId: string): ModeState;
    /**
     * Expire stale pending approvals (§12.7 APPROVAL_TIMEOUT — no switch).
     * Hosts may sweep everything; every service call also sweeps its own
     * session lazily, so expiry is observed without any timer dependency.
     */
    expireApprovals(now?: Date): number;
    private sweepExpired;
    private clearPending;
    private pendingView;
    private requireState;
}
//# sourceMappingURL=ModeSwitchService.d.ts.map