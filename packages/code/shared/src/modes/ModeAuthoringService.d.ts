/**
 * ModeAuthoringService — custom modes by natural language (PLAN §13).
 *
 * The LLM sits at the CENTER and the domain stays provider-agnostic: the host
 * injects a ModeAuthoringPort (any model, any gateway), the service feeds it
 * the live catalog and the creator's authority, and the model answers with a
 * ModeSpec-shaped draft plus a plain-language preview IN THE LANGUAGE OF THE
 * REQUEST — no hardcoded strings, no forced vocabulary. The domain then does
 * what it always does: validate fail-closed, require approval for anything
 * that can write or execute, register versioned, publish events.
 *
 * Agent-facing methods use the canonical tool names (ADR-MODES-010):
 * create_draft, validate_draft, activate_draft, rollback.
 */
import { type ModeSpec } from './ModeSpec.js';
import type { ModeRegistry } from './ModeRegistry.js';
import { type ModeRepository } from './ModeRepository.js';
import type { ModeEventBus } from './ModeEventBus.js';
import type { SecurityTier } from './SecurityTier.js';
import { type ModeView } from './ModeState.js';
import type { CentralApprovalPort } from './integration/ModeApprovalGateway.js';
/** What the model needs to draft well: the ask, the catalog, the ceiling. */
export interface ModeAuthoringRequest {
    readonly sessionId: string;
    readonly requestedBy: string;
    readonly naturalLanguage: string;
}
/** The model's answer: a spec-shaped draft and its plain-language preview. */
export interface ModeAuthoringDraftResult {
    readonly spec: unknown;
    /** Plain-language summary in the request's own language (§13.5). */
    readonly preview: string;
}
/** The port any model gateway binds — the LLM at the center, agnostic. */
export interface ModeAuthoringPort {
    draftFromRequest(request: ModeAuthoringRequest, catalog: readonly ModeView[], authorityCeiling: SecurityTier): Promise<ModeAuthoringDraftResult>;
}
export interface CreatedDraft {
    readonly draftId: string;
    readonly preview: string;
    readonly spec: ModeSpec;
}
export interface ActivationRequirement {
    /** Mutating custom modes require central approval (§10.3, §13.7). */
    readonly approvalRequired: boolean;
    readonly proposalId: string | null;
}
export declare class ModeAuthoringService {
    private readonly deps;
    private readonly drafts;
    private draftCounter;
    /** Activation proposals pending centrally: proposalId -> draft + ceiling. */
    private readonly activations;
    private readonly recentDrafts;
    constructor(deps: {
        readonly llm: ModeAuthoringPort;
        readonly registry: ModeRegistry;
        readonly bus: ModeEventBus;
        readonly central: CentralApprovalPort;
        /** Persistence for ACTIVATED modes; drafts stay in-memory (§13/§17). */
        readonly repository?: ModeRepository;
        /** Host hook for activations that fail after central approval. */
        readonly onActivationError?: (error: unknown, draftId: string) => void;
    });
    /** mode.create_draft — draft a custom mode from natural language. */
    /** Rate limit: max drafts per creator per window. */
    private checkAuthoringRate;
    create_draft(request: ModeAuthoringRequest, actorCeiling: SecurityTier): Promise<CreatedDraft>;
    /** mode.validate_draft — full semantic validation, never touching the catalog. */
    validate_draft(draftId: string, actorCeiling: SecurityTier): {
        readonly valid: true;
        readonly spec: ModeSpec;
    };
    /** mode.activate_draft — approve (when required), register, persist. */
    activate_draft(draftId: string, actor: {
        readonly actorId: string;
        readonly ceiling: SecurityTier;
    }): Promise<ActivationRequirement & {
        readonly view: ModeView | null;
    }>;
    /** Wire central decisions: an approved activation lands for real. */
    attachActivationApprovals(): () => void;
    /** Route one central decision to its consumer (mode activation). */
    dispatchCentralDecision(decision: {
        proposalId: string;
        approved: boolean;
        resolvedBy: string;
    }): void;
    /**
     * Atomic activation: persist FIRST (a failed save means nothing entered the
     * catalog), then register, then the draft is consumed. The registry emits
     * mode.created on the shared bus; every surface sees the new mode.
     */
    private commitActivation;
    /** mode.rollback — a new activation pointing at a preserved version (§17.4). */
    rollback(modeId: string, toVersion: number, actor: {
        readonly actorId: string;
        readonly ceiling: SecurityTier;
    }): Promise<ModeView>;
    preview(draftId: string): string;
    private requireDraft;
}
//# sourceMappingURL=ModeAuthoringService.d.ts.map